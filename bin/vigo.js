#!/usr/bin/env node

import { parseArgs } from '../lib/cli.js';
import { isTmuxInstalled, hasSession, createSession } from '../lib/tmux.js';
import { isAgentInstalled, checkAgentAuth } from '../lib/cursor.js';
import { startServer } from '../lib/server.js';
import { startTunnel, checkNgrokRunning } from '../lib/tunnel.js';
import { findAvailablePort } from '../lib/port.js';
import { config } from '../lib/config.js';
import crypto from 'crypto';

const VERSION = '1.2.0';

function printBanner(info) {
  const accessUrl = info.tunnelUrl 
    ? `${info.tunnelUrl}/t/${info.token}`
    : `${info.localUrl}/t/${info.token}`;
  
  const lockStr = info.lockTimeout > 0 ? `${info.lockTimeout}min` : 'off';
  const exitStr = info.exitTimeout > 0 ? `${info.exitTimeout}min` : 'off';
  const timeoutStr = `lock:${lockStr} exit:${exitStr}`;

  const toolTitle = info.tool === 'cursor' ? 'Cursor Agent' : 'Claude Code';
  const header = `aigo - ${toolTitle} Web Terminal`;

  console.log('');
  console.log('┌────────────────────────────────────────┐');
  console.log(`│  ${header.padEnd(37)}│`);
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
aigo v${VERSION} - Stream Claude Code or Cursor Agent to the web

Usage:
  aigo [options] claude [claude-args]
  aigo [options] cursor [cursor-args]
  aigo [options] agent [agent-args]
  aigo [options] --attach <session>

Tools:
  claude                    Use Claude Code CLI
  cursor, agent             Use Cursor Agent CLI

Options:
  --port, -p <port>         Web server port (default: ${config.defaultPort}, auto-selects if busy)
  --session, -s <name>      tmux session name (default: claude-code or cursor-agent)
  --tunnel, -t <type>       Tunnel: ngrok, cloudflared, none (default: ${config.defaultTunnel})
  --attach, -a <session>    Attach to existing tmux session (don't start new)
  --password, -P <pass>     Custom password (default: auto-generated ${config.passwordLength}-char)
  --timeout, -T <mins>      Lock screen after inactivity (default: disabled)
  --exit-timeout, -E <mins> Exit session after inactivity (default: disabled)
  --help, -h                Show this help message
  --version, -v             Show version

Examples:
  aigo claude                           Start Claude Code with ngrok tunnel
  aigo cursor                           Start Cursor Agent with ngrok tunnel
  aigo --tunnel none claude             Local only (no tunnel)
  aigo -p 8080 -s myproject cursor      Custom port and session
  aigo claude --model sonnet            Pass args to Claude
  aigo cursor --model gpt-5             Pass args to Cursor Agent
  aigo --attach myproject               Attach to existing session
  aigo -P mypass123 cursor              Custom password
`);
}

async function main() {
  const { aigoArgs, toolArgs, tool } = parseArgs(process.argv.slice(2));
  
  // Handle help and version
  if (aigoArgs.help) {
    printHelp();
    process.exit(0);
  }
  
  if (aigoArgs.version) {
    console.log(`aigo v${VERSION}`);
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
  
  // Determine which tool to use (from config default)
  const activeTool = tool || config.defaultTool;
  const toolConfig = config.tools[activeTool];
  
  // Check if the tool CLI is installed (for non-attach mode)
  if (!aigoArgs.attach && activeTool === 'cursor') {
    if (!isAgentInstalled()) {
      console.error('Error: Cursor Agent CLI is not installed or not in PATH');
      console.error('');
      console.error('Install Cursor CLI:');
      console.error('  curl https://cursor.com/install -fsS | bash');
      console.error('');
      console.error('Then authenticate:');
      console.error('  agent login');
      process.exit(1);
    }
    
    // Check authentication
    const authStatus = checkAgentAuth();
    if (!authStatus.authenticated) {
      console.error('Warning: Cursor Agent may not be authenticated');
      console.error(`  ${authStatus.message}`);
      console.error('');
      console.error('To authenticate:');
      console.error('  agent login');
      console.error('  # or set CURSOR_API_KEY environment variable');
      console.error('');
    }
  }
  
  const sessionName = aigoArgs.session || toolConfig.defaultSession;
  const requestedPort = aigoArgs.port || config.defaultPort;
  const tunnelType = aigoArgs.tunnel || config.defaultTunnel;
  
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
  
  // Generate secure token
  const token = crypto.randomBytes(config.tokenBytes).toString('hex');
  
  // Use custom password or generate password from config
  let password;
  if (aigoArgs.password) {
    password = aigoArgs.password;
  } else {
    password = '';
    const randomBytes = crypto.randomBytes(config.passwordLength);
    for (let i = 0; i < config.passwordLength; i++) {
      password += config.passwordChars[randomBytes[i] % config.passwordChars.length];
    }
  }
  
  // Timeout settings (in minutes) - use config defaults
  const lockTimeout = aigoArgs.timeout !== null ? aigoArgs.timeout : config.lockTimeout;
  const exitTimeout = aigoArgs.exitTimeout !== null ? aigoArgs.exitTimeout : config.exitTimeout;
  
  // Handle --attach mode
  if (aigoArgs.attach) {
    const attachSession = typeof aigoArgs.attach === 'string' ? aigoArgs.attach : sessionName;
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
      // Create new session with the selected tool
      console.log(`✓ Creating tmux session: ${sessionName} (${toolConfig.name})`);
      createSession(sessionName, toolConfig.command, toolArgs);
    }
  }
  
  const actualSession = aigoArgs.attach || sessionName;
  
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
  
  // Start tunnel if requested (ngrok is now default)
  let tunnelUrl = null;
  let tunnel = null;
  if (tunnelType !== 'none') {
    // Check for existing ngrok process before starting
    if (tunnelType === 'ngrok') {
      const ngrokStatus = checkNgrokRunning();
      if (ngrokStatus.running) {
        console.error('');
        console.error('Error: An ngrok process is already running.');
        console.error('Free ngrok accounts only allow 1 simultaneous tunnel.');
        console.error('');
        console.error('To kill the existing ngrok process, run:');
        if (process.platform === 'win32') {
          console.error(`  taskkill /F /PID ${ngrokStatus.pids.join(' /PID ')}`);
        } else {
          console.error(`  kill ${ngrokStatus.pids.join(' ')}`);
        }
        console.error('');
        console.error('Or to run without a tunnel:');
        console.error('  aigo --tunnel none cursor');
        console.error('');
        process.exit(1);
      }
    }
    
    console.log(`✓ Starting ${tunnelType} tunnel...`);
    try {
      tunnel = await startTunnel(tunnelType, port);
      tunnelUrl = tunnel.url;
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
    exitTimeout,
    tool: activeTool
  });
  
  // Keep process alive and handle cleanup
  process.on('SIGINT', () => {
    console.log('\nShutting down server...');
    
    // Kill tunnel if running
    if (tunnel) {
      tunnel.kill();
    }
    
    console.log(`tmux session '${actualSession}' is still running.`);
    console.log(`Re-attach with: aigo --attach ${actualSession}`);
    console.log(`Or directly: tmux attach -t ${actualSession}`);
    server.close();
    process.exit(0);
  });
  
  process.on('SIGTERM', () => {
    if (tunnel) {
      tunnel.kill();
    }
    server.close();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
