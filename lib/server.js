import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import pty from 'node-pty';
import { getTmuxPath } from './tmux.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Start the web server with WebSocket support
 */
export function startServer({ port, token, session }) {
  return new Promise((resolve, reject) => {
    const app = express();
    const server = createServer(app);
    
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
    
    wss.on('connection', (ws) => {
      console.log('WebSocket client connected');
      
      let ptyProcess = null;
      
      try {
        // Get full path to tmux (needed for node-pty on some systems)
        const tmuxBin = getTmuxPath() || 'tmux';
        console.log(`Spawning PTY: ${tmuxBin} attach-session -t ${session}`);
        
        // Spawn pty attached to tmux session
        ptyProcess = pty.spawn(tmuxBin, ['attach-session', '-t', session], {
          name: 'xterm-256color',
          cols: 80,
          rows: 24,
          cwd: process.env.HOME,
          env: {
            ...process.env,
            TERM: 'xterm-256color'
          }
        });
      } catch (err) {
        console.error('Failed to spawn PTY:', err.message);
        console.error('Full error:', err);
        ws.send(`\r\n\x1b[31mError: Failed to attach to tmux session '${session}'\x1b[0m\r\n`);
        ws.send(`\r\n\x1b[33mMake sure the tmux session exists:\x1b[0m\r\n`);
        ws.send(`  tmux new-session -d -s ${session}\r\n`);
        ws.send(`\r\nOr start vigo with 'claude' to create a new session:\r\n`);
        ws.send(`  vigo claude\r\n\r\n`);
        ws.close(1011, 'PTY spawn failed');
        return;
      }
      
      // Pipe PTY output to WebSocket
      ptyProcess.onData((data) => {
        try {
          if (ws.readyState === ws.OPEN) {
            ws.send(data);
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
      
      // Handle incoming WebSocket messages
      ws.on('message', (data) => {
        if (!ptyProcess) return;
        
        try {
          // Try to parse as JSON for control messages
          const message = data.toString();
          
          // Check if it's a resize command
          if (message.startsWith('{"type":"resize"')) {
            const parsed = JSON.parse(message);
            if (parsed.type === 'resize' && parsed.cols && parsed.rows) {
              ptyProcess.resize(parsed.cols, parsed.rows);
              return;
            }
          }
          
          // Otherwise, treat as terminal input
          ptyProcess.write(message);
        } catch (err) {
          // Not JSON, treat as regular input
          ptyProcess.write(data.toString());
        }
      });
      
      ws.on('close', () => {
        console.log('WebSocket client disconnected');
        if (ptyProcess) {
          ptyProcess.kill();
        }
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
