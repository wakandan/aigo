#!/usr/bin/env node

import { parseArgs } from '../lib/cli.js';
import { isTmuxInstalled, hasSession, createSession } from '../lib/tmux.js';
import { startServer } from '../lib/server.js';
import { startTunnel } from '../lib/tunnel.js';
import { findAvailablePort } from '../lib/port.js';
import crypto from 'crypto';

const VERSION = '1.0.0';

function printBanner(info) {
  const accessUrl = info.tunnelUrl 
    ? `${info.tunnelUrl}/t/${info.token}`
    : `${info.localUrl}/t/${info.token}`;
  
  const lockStr = info.lockTimeout > 0 ? `${info.lockTimeout}min` : 'off';
  const exitStr = info.exitTimeout > 0 ? `${info.exitTimeout}min` : 'off';
  const timeoutStr = `lock:${lockStr} exit:${exitStr}`;

  console.log('');
  console.log('┌────────────────────────────────────────┐');
  console.log('│  vigo - Claude Code Web Terminal       │');
  console.log('├────────────────────────────────────────┤');
  console.log(`│  Session:  ${info.session.padEnd(27)}│`);
  console.log(`│  Local:    ${info.localUrl.padEnd(27)}│`);
  if (info.tunnelUrl) {
    console.log(`│  Tunnel:   ${info.tunnelUrl.padEnd(27)}│`);
  }
  console.log(`│  Password: ${info.password.padEnd(27)}│`);
  console.log(`│  Timeout:  ${timeoutStr.padEnd(27)}│`);
  console.log('└────────────────────────────────────────┘');
  console.log('');
  console.log('Access URL:');
  console.log(`  ${accessUrl}`);
  console.log('');
  console.log('Press Ctrl+C to stop (tmux session persists)');
  console.log('');
}

function printHelp() {
  console.log(`
vigo v${VERSION} - Stream Claude Code to the web

Usage:
  vigo [options] claude [claude-args]
  vigo [options] --attach <session>

Options:
  --port, -p <port>         Web server port (default: 3000, auto-selects if busy)
  --session, -s <name>      tmux session name (default: claude-code)
  --tunnel, -t <type>       Auto-start tunnel: ngrok, cloudflared, none (default: none)
  --attach, -a <session>    Attach to existing tmux session (don't start claude)
  --password, -P <pass>     Custom password (default: auto-generated 6-char)
  --timeout, -T <mins>      Lock screen after inactivity (default: 15, 0=disabled)
  --exit-timeout, -E <mins> Exit session after inactivity (default: 30, 0=disabled)
  --help, -h                Show this help message
  --version, -v             Show version

Examples:
  vigo claude                           Start claude in tmux + web server
  vigo --tunnel ngrok claude            With ngrok tunnel
  vigo -p 8080 -s myproject claude      Custom port and session
  vigo claude --model sonnet            Pass args to claude
  vigo --attach myproject               Attach to existing session
  vigo -P mypass123 claude              Custom password
  vigo -T 30 -E 60 claude               30min lock, 60min exit timeout
`);
}

async function main() {
  const { vigoArgs, claudeArgs } = parseArgs(process.argv.slice(2));
  
  // Handle help and version
  if (vigoArgs.help) {
    printHelp();
    process.exit(0);
  }
  
  if (vigoArgs.version) {
    console.log(`vigo v${VERSION}`);
    process.exit(0);
  }
  
  // Check if tmux is installed
  if (!isTmuxInstalled()) {
    console.error('Error: tmux is not installed or not in PATH');
    console.error('');
    console.error('Install tmux:');
    console.error('  macOS:  brew install tmux');
    console.error('  Ubuntu: sudo apt install tmux');
    console.error('  Arch:   sudo pacman -S tmux');
    process.exit(1);
  }
  
  const sessionName = vigoArgs.session || 'claude-code';
  const requestedPort = vigoArgs.port || 3000;
  const tunnelType = vigoArgs.tunnel || 'none';
  
  // Find available port
  let port;
  try {
    port = await findAvailablePort(requestedPort);
    if (port !== requestedPort) {
      console.log(`⚠ Port ${requestedPort} in use, using port ${port} instead`);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
  
  // Generate secure token (16 bytes = 32 hex chars, short enough for easy copying)
  const token = crypto.randomBytes(16).toString('hex');
  
  // Use custom password or generate 6-char alphanumeric password
  let password;
  if (vigoArgs.password) {
    password = vigoArgs.password;
  } else {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; // no ambiguous chars
    password = '';
    const randomBytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      password += chars[randomBytes[i] % chars.length];
    }
  }
  
  // Timeout settings (in minutes)
  const lockTimeout = vigoArgs.timeout !== null ? vigoArgs.timeout : 15;    // Lock screen after X mins
  const exitTimeout = vigoArgs.exitTimeout !== null ? vigoArgs.exitTimeout : 30; // Exit after Y mins
  
  // Handle --attach mode
  if (vigoArgs.attach) {
    const attachSession = typeof vigoArgs.attach === 'string' ? vigoArgs.attach : sessionName;
    if (!hasSession(attachSession)) {
      console.error(`Error: tmux session '${attachSession}' does not exist`);
      console.error(`Create it first with: tmux new-session -s ${attachSession}`);
      process.exit(1);
    }
    console.log(`✓ Attaching to existing tmux session: ${attachSession}`);
  } else {
    // Check if session already exists
    if (hasSession(sessionName)) {
      console.log(`✓ Using existing tmux session: ${sessionName}`);
    } else {
      // Create new session with claude
      console.log(`✓ Creating tmux session: ${sessionName}`);
      createSession(sessionName, claudeArgs);
    }
  }
  
  const actualSession = vigoArgs.attach || sessionName;
  
  // Start web server
  console.log(`✓ Starting web server on port ${port}...`);
  const server = await startServer({ 
    port, 
    token, 
    password, 
    session: actualSession,
    lockTimeout,
    exitTimeout
  });
  
  // Start tunnel if requested
  let tunnelUrl = null;
  if (tunnelType !== 'none') {
    console.log(`✓ Starting ${tunnelType} tunnel...`);
    try {
      const tunnel = await startTunnel(tunnelType, port);
      tunnelUrl = tunnel.url;
      
      // Cleanup tunnel on exit
      process.on('SIGINT', () => {
        tunnel.kill();
        process.exit(0);
      });
      process.on('SIGTERM', () => {
        tunnel.kill();
        process.exit(0);
      });
    } catch (err) {
      console.error(`Warning: Failed to start ${tunnelType} tunnel: ${err.message}`);
      console.error('Continuing without tunnel...');
    }
  }
  
  // Print access info
  printBanner({
    session: actualSession,
    localUrl: `http://localhost:${port}`,
    tunnelUrl,
    token,
    password,
    lockTimeout,
    exitTimeout
  });
  
  // Keep process alive
  process.on('SIGINT', () => {
    console.log('\nShutting down server...');
    console.log(`tmux session '${actualSession}' is still running.`);
    console.log(`Re-attach with: vigo --attach ${actualSession}`);
    console.log(`Or directly: tmux attach -t ${actualSession}`);
    server.close();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
