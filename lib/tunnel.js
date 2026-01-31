import { spawn, execSync } from 'child_process';

/**
 * Check if ngrok is already running
 * Returns { running: boolean, pids: number[] }
 */
export function checkNgrokRunning() {
  try {
    let output;
    if (process.platform === 'win32') {
      output = execSync('tasklist /FI "IMAGENAME eq ngrok.exe" /FO CSV /NH 2>nul', { encoding: 'utf8' });
      const lines = output.trim().split('\n').filter(l => l.includes('ngrok.exe'));
      if (lines.length > 0) {
        // Extract PIDs from CSV format: "ngrok.exe","1234",...
        const pids = lines.map(l => {
          const match = l.match(/"ngrok\.exe","(\d+)"/);
          return match ? parseInt(match[1], 10) : null;
        }).filter(Boolean);
        return { running: true, pids };
      }
    } else {
      output = execSync('pgrep -f "ngrok http" 2>/dev/null || true', { encoding: 'utf8' });
      const pids = output.trim().split('\n').filter(Boolean).map(p => parseInt(p, 10));
      if (pids.length > 0) {
        return { running: true, pids };
      }
    }
  } catch (e) {
    // pgrep returns non-zero if no process found, which is fine
  }
  return { running: false, pids: [] };
}

/**
 * Start a tunnel (ngrok or cloudflared) and return the public URL
 */
export async function startTunnel(type, port) {
  if (type === 'ngrok') {
    return startNgrok(port);
  } else if (type === 'cloudflared') {
    return startCloudflared(port);
  } else {
    throw new Error(`Unknown tunnel type: ${type}. Use 'ngrok' or 'cloudflared'`);
  }
}

/**
 * Start ngrok and extract the public URL
 */
function startNgrok(port) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ngrok', ['http', port.toString(), '--log', 'stdout'], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    
    let output = '';
    let resolved = false;
    
    proc.stdout.on('data', (data) => {
      output += data.toString();
      
      // Look for the URL in ngrok output
      // Format: url=https://xxxx.ngrok.io or url=https://xxxx.ngrok-free.app
      const urlMatch = output.match(/url=(https:\/\/[^\s]+)/);
      if (urlMatch && !resolved) {
        resolved = true;
        resolve({
          url: urlMatch[1],
          kill: () => proc.kill()
        });
      }
    });
    
    proc.stderr.on('data', (data) => {
      output += data.toString();
    });
    
    proc.on('error', (err) => {
      if (!resolved) {
        reject(new Error(`Failed to start ngrok: ${err.message}. Is ngrok installed?`));
      }
    });
    
    proc.on('exit', (code) => {
      if (!resolved) {
        reject(new Error(`ngrok exited with code ${code}. Output: ${output}`));
      }
    });
    
    // Timeout after 30 seconds
    setTimeout(() => {
      if (!resolved) {
        proc.kill();
        reject(new Error('Timeout waiting for ngrok URL'));
      }
    }, 30000);
  });
}

/**
 * Start cloudflared and extract the public URL
 */
function startCloudflared(port) {
  return new Promise((resolve, reject) => {
    const proc = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${port}`], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    
    let output = '';
    let resolved = false;
    
    const handleOutput = (data) => {
      output += data.toString();
      
      // Look for the URL in cloudflared output
      // Format: https://xxxx.trycloudflare.com
      const urlMatch = output.match(/(https:\/\/[^\s]+\.trycloudflare\.com)/);
      if (urlMatch && !resolved) {
        resolved = true;
        resolve({
          url: urlMatch[1],
          kill: () => proc.kill()
        });
      }
    };
    
    proc.stdout.on('data', handleOutput);
    proc.stderr.on('data', handleOutput); // cloudflared outputs to stderr
    
    proc.on('error', (err) => {
      if (!resolved) {
        reject(new Error(`Failed to start cloudflared: ${err.message}. Is cloudflared installed?`));
      }
    });
    
    proc.on('exit', (code) => {
      if (!resolved) {
        reject(new Error(`cloudflared exited with code ${code}. Output: ${output}`));
      }
    });
    
    // Timeout after 30 seconds
    setTimeout(() => {
      if (!resolved) {
        proc.kill();
        reject(new Error('Timeout waiting for cloudflared URL'));
      }
    }, 30000);
  });
}
