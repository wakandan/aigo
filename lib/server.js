import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import pty from 'node-pty';
import { getTmuxPath, killSession } from './tmux.js';
import { config } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// IP-based brute-force tracking (persists across connections)
// Map<ip, { attempts: number, lockedUntil: number | null }>
const ipAttempts = new Map();

/**
 * Get client IP from request, checking forwarded headers for tunnels
 */
function getClientIp(req) {
  // Check X-Forwarded-For header (used by ngrok, cloudflared, proxies)
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    // Take the first IP in the chain (original client)
    return forwarded.split(',')[0].trim();
  }
  // Fall back to direct connection IP
  return req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
}

/**
 * Check if IP is locked out
 */
function isIpLockedOut(ip) {
  const record = ipAttempts.get(ip);
  if (!record) return false;
  if (record.lockedUntil && Date.now() < record.lockedUntil) {
    return true;
  }
  // Lockout expired, reset
  if (record.lockedUntil && Date.now() >= record.lockedUntil) {
    ipAttempts.delete(ip);
    return false;
  }
  return false;
}

/**
 * Get remaining lockout time in ms
 */
function getLockoutRemaining(ip) {
  const record = ipAttempts.get(ip);
  if (!record || !record.lockedUntil) return 0;
  return Math.max(0, record.lockedUntil - Date.now());
}

/**
 * Record failed attempt for IP
 */
function recordFailedAttempt(ip) {
  let record = ipAttempts.get(ip);
  if (!record) {
    record = { attempts: 0, lockedUntil: null };
    ipAttempts.set(ip, record);
  }
  record.attempts++;
  
  // Check if should lock out
  if (record.attempts >= config.maxAuthAttempts) {
    record.lockedUntil = Date.now() + (config.authLockoutMins * 60 * 1000);
    console.log(`IP ${ip} locked out for ${config.authLockoutMins} minutes`);
  }
  
  return record;
}

/**
 * Reset attempts for IP (on successful auth)
 */
function resetIpAttempts(ip) {
  ipAttempts.delete(ip);
}

/**
 * Start the web server with WebSocket support
 */
export function startServer({ port, token, password, session, lockTimeout, exitTimeout }) {
  return new Promise((resolve, reject) => {
    const app = express();
    const server = createServer(app);
    
    // Track last activity for exit timeout
    let lastActivityTime = Date.now();
    let exitTimer = null;
    let hasActiveConnection = false;
    
    // Update activity timestamp
    const updateActivity = () => {
      lastActivityTime = Date.now();
    };
    
    // Start exit timeout checker
    const startExitTimer = () => {
      if (exitTimeout <= 0 || exitTimer) return;
      
      exitTimer = setInterval(() => {
        const inactiveMinutes = (Date.now() - lastActivityTime) / 1000 / 60;
        
        if (inactiveMinutes >= exitTimeout) {
          console.log(`\nSession inactive for ${exitTimeout} minutes. Exiting...`);
          
          // Kill tmux session
          killSession(session);
          console.log(`Killed tmux session: ${session}`);
          
          // Notify all connected clients
          wss.clients.forEach(client => {
            if (client.readyState === client.OPEN) {
              client.send(JSON.stringify({ type: 'session_expired' }));
              client.close(1000, 'Session expired due to inactivity');
            }
          });
          
          // Stop timer and exit
          clearInterval(exitTimer);
          server.close();
          process.exit(0);
        }
      }, 60000); // Check every minute
    };
    
    // Serve static files from public directory
    const publicPath = path.join(__dirname, '..', 'public');
    app.use('/static', express.static(publicPath));
    
    // Token validation middleware
    const validateToken = (req, res, next) => {
      const urlToken = req.params.token;
      if (urlToken !== token) {
        return res.status(403).send('Forbidden: Invalid token');
      }
      next();
    };
    
    // Serve terminal page at /t/:token
    app.get('/t/:token', validateToken, (req, res) => {
      res.sendFile(path.join(publicPath, 'index.html'));
    });
    
    // Health check endpoint
    app.get('/health', (req, res) => {
      res.json({ status: 'ok' });
    });
    
    // WebSocket server
    const wss = new WebSocketServer({ server, path: `/ws/${token}` });
    
    wss.on('connection', (ws, req) => {
      const clientIp = getClientIp(req);
      console.log(`WebSocket client connected from ${clientIp}`);
      hasActiveConnection = true;
      updateActivity();
      
      // Start exit timer on first connection
      startExitTimer();
      
      let ptyProcess = null;
      let authenticated = false;
      
      // Check if IP is already locked out
      if (isIpLockedOut(clientIp)) {
        const remainingMs = getLockoutRemaining(clientIp);
        const remainingMins = Math.ceil(remainingMs / 60000);
        console.log(`IP ${clientIp} is locked out for ${remainingMins} more minutes`);
        ws.send(JSON.stringify({ 
          type: 'auth_locked', 
          message: `Too many failed attempts. Try again in ${remainingMins} minute${remainingMins !== 1 ? 's' : ''}.`,
          lockoutRemainingMs: remainingMs
        }));
        ws.close(1008, 'IP locked out');
        return;
      }
      
      // Get current attempt count for this IP
      const ipRecord = ipAttempts.get(clientIp);
      const currentAttempts = ipRecord ? ipRecord.attempts : 0;
      
      // Send auth request
      ws.send(JSON.stringify({ type: 'auth_required' }));
      
      // Handle incoming WebSocket messages
      ws.on('message', (data) => {
        const message = data.toString();
        
        // Handle authentication
        if (!authenticated) {
          try {
            const parsed = JSON.parse(message);
            if (parsed.type === 'auth' && parsed.password) {
              // Check if IP is locked out (could have been locked by another connection)
              if (isIpLockedOut(clientIp)) {
                const remainingMs = getLockoutRemaining(clientIp);
                const remainingMins = Math.ceil(remainingMs / 60000);
                console.log(`IP ${clientIp} is locked out`);
                ws.send(JSON.stringify({ 
                  type: 'auth_locked', 
                  message: `Too many failed attempts. Try again in ${remainingMins} minute${remainingMins !== 1 ? 's' : ''}.`,
                  lockoutRemainingMs: remainingMs
                }));
                ws.close(1008, 'IP locked out');
                return;
              }
              
              if (parsed.password === password) {
                authenticated = true;
                resetIpAttempts(clientIp); // Clear failed attempts on success
                updateActivity();
                console.log(`Client ${clientIp} authenticated successfully`);
                
                // Send auth success with config
                ws.send(JSON.stringify({ 
                  type: 'auth_success',
                  config: {
                    lockTimeout: lockTimeout,   // minutes
                    exitTimeout: exitTimeout    // minutes
                  }
                }));
                
                // Now spawn the PTY
                try {
                  const tmuxBin = getTmuxPath() || 'tmux';
                  console.log(`Spawning PTY: ${tmuxBin} attach-session -t ${session}`);
                  
                  ptyProcess = pty.spawn(tmuxBin, ['attach-session', '-t', session], {
                    name: 'xterm-256color',
                    cols: parsed.cols || 80,
                    rows: parsed.rows || 24,
                    cwd: process.env.HOME,
                    env: {
                      ...process.env,
                      TERM: 'xterm-256color'
                    }
                  });
                  
                  // Pipe PTY output to WebSocket
                  ptyProcess.onData((ptyData) => {
                    try {
                      if (ws.readyState === ws.OPEN) {
                        ws.send(ptyData);
                      }
                    } catch (err) {
                      console.error('Error sending to WebSocket:', err);
                    }
                  });
                  
                  ptyProcess.onExit(({ exitCode, signal }) => {
                    console.log(`PTY exited with code ${exitCode}, signal ${signal}`);
                    if (ws.readyState === ws.OPEN) {
                      ws.close();
                    }
                  });
                } catch (err) {
                  console.error('Failed to spawn PTY:', err.message);
                  ws.send(`\r\n\x1b[31mError: Failed to attach to tmux session '${session}'\x1b[0m\r\n`);
                  ws.close(1011, 'PTY spawn failed');
                }
              } else {
                // Authentication failed - use IP-based tracking
                const record = recordFailedAttempt(clientIp);
                const attemptsRemaining = config.maxAuthAttempts - record.attempts;
                console.log(`Client ${clientIp} authentication failed (attempt ${record.attempts}/${config.maxAuthAttempts})`);
                
                // Calculate delay for client-side countdown (after threshold)
                let delayMs = 0;
                if (record.attempts >= config.authDelayThreshold) {
                  delayMs = config.authBaseDelayMs * Math.pow(2, record.attempts - config.authDelayThreshold);
                }
                
                // Check if should lock out
                if (record.attempts >= config.maxAuthAttempts) {
                  const lockoutMs = config.authLockoutMins * 60 * 1000;
                  ws.send(JSON.stringify({ 
                    type: 'auth_locked', 
                    message: `Too many failed attempts. Try again in ${config.authLockoutMins} minutes.`,
                    lockoutRemainingMs: lockoutMs
                  }));
                  ws.close(1008, 'Too many failed attempts');
                } else {
                  ws.send(JSON.stringify({ 
                    type: 'auth_failed',
                    attemptsRemaining: attemptsRemaining,
                    delayMs: delayMs  // Client will show countdown and disable input
                  }));
                }
              }
              return;
            }
          } catch {
            // Not JSON or not auth message
          }
          return; // Ignore all messages until authenticated
        }
        
        // Already authenticated - handle messages
        try {
          const parsed = JSON.parse(message);
          
          // Handle activity ping (resets server-side timer)
          if (parsed.type === 'activity') {
            updateActivity();
            return;
          }
          
          // Handle resize command
          if (parsed.type === 'resize' && parsed.cols && parsed.rows) {
            updateActivity();
            if (ptyProcess) {
              ptyProcess.resize(parsed.cols, parsed.rows);
            }
            return;
          }
          
          // Handle re-auth (after lock screen)
          if (parsed.type === 're-auth' && parsed.password) {
            // Check if IP is locked out
            if (isIpLockedOut(clientIp)) {
              const remainingMs = getLockoutRemaining(clientIp);
              const remainingMins = Math.ceil(remainingMs / 60000);
              ws.send(JSON.stringify({ 
                type: 'auth_locked', 
                message: `Too many failed attempts. Try again in ${remainingMins} minute${remainingMins !== 1 ? 's' : ''}.`,
                lockoutRemainingMs: remainingMs
              }));
              ws.close(1008, 'IP locked out');
              return;
            }
            
            if (parsed.password === password) {
              resetIpAttempts(clientIp);
              updateActivity();
              ws.send(JSON.stringify({ type: 'auth_success' }));
            } else {
              const record = recordFailedAttempt(clientIp);
              const attemptsRemaining = config.maxAuthAttempts - record.attempts;
              console.log(`Re-auth failed for ${clientIp} (attempt ${record.attempts}/${config.maxAuthAttempts})`);
              
              let delayMs = 0;
              if (record.attempts >= config.authDelayThreshold) {
                delayMs = config.authBaseDelayMs * Math.pow(2, record.attempts - config.authDelayThreshold);
              }
              
              if (record.attempts >= config.maxAuthAttempts) {
                const lockoutMs = config.authLockoutMins * 60 * 1000;
                ws.send(JSON.stringify({ 
                  type: 'auth_locked', 
                  message: `Too many failed attempts. Try again in ${config.authLockoutMins} minutes.`,
                  lockoutRemainingMs: lockoutMs
                }));
                ws.close(1008, 'Too many failed attempts');
              } else {
                ws.send(JSON.stringify({ 
                  type: 'auth_failed',
                  attemptsRemaining: attemptsRemaining,
                  delayMs: delayMs
                }));
              }
            }
            return;
          }
          
          // Handle full cleanup request
          if (parsed.type === 'cleanup') {
            console.log('\nFull cleanup requested from web client...');
            
            // Kill PTY first
            if (ptyProcess) {
              ptyProcess.kill();
            }
            
            // Kill tmux session
            killSession(session);
            console.log(`Killed tmux session: ${session}`);
            
            // Notify client
            ws.send(JSON.stringify({ type: 'cleanup_complete' }));
            
            // Close all WebSocket connections
            wss.clients.forEach(client => {
              if (client.readyState === client.OPEN) {
                client.close(1000, 'Cleanup requested');
              }
            });
            
            // Stop exit timer
            if (exitTimer) clearInterval(exitTimer);
            
            // Give time for cleanup message to send, then exit
            setTimeout(() => {
              console.log('Server shutting down...');
              server.close();
              process.exit(0);
            }, 500);
            return;
          }
          
          // Handle history capture request
          if (parsed.type === 'capture_history') {
            updateActivity();
            try {
              const tmuxBin = getTmuxPath() || 'tmux';
              // Capture entire scrollback buffer from tmux session
              // -p: print to stdout, -S -: start from beginning, -E -: end at bottom
              const historyData = execSync(
                `${tmuxBin} capture-pane -t "${session}:0" -p -S - -E -`,
                { encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 } // 10MB max
              );
              ws.send(JSON.stringify({ 
                type: 'history_data', 
                data: historyData 
              }));
            } catch (err) {
              console.error('Failed to capture history:', err.message);
              ws.send(JSON.stringify({ 
                type: 'history_error', 
                error: 'Failed to capture terminal history' 
              }));
            }
            return;
          }
        } catch {
          // Not JSON - treat as terminal input
        }
        
        // Terminal input
        if (ptyProcess) {
          updateActivity();
          ptyProcess.write(message);
        }
      });
      
      ws.on('close', () => {
        console.log('WebSocket client disconnected');
        if (ptyProcess) {
          ptyProcess.kill();
        }
        
        // Check if any connections remain
        hasActiveConnection = wss.clients.size > 0;
      });
      
      ws.on('error', (err) => {
        console.error('WebSocket error:', err);
        if (ptyProcess) {
          ptyProcess.kill();
        }
      });
    });
    
    // Handle upgrade requests - only allow valid token
    server.on('upgrade', (request, socket, head) => {
      const expectedPath = `/ws/${token}`;
      if (request.url !== expectedPath) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    });
    
    server.listen(port, () => {
      resolve(server);
    });
    
    server.on('error', (err) => {
      reject(err);
    });
  });
}
