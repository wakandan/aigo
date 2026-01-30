# Vigo - Claude Code Web Terminal

## Overview

**vigo** is a CLI tool that lets you run Claude Code remotely from any device. It wraps Claude in a tmux session and streams it to your browser via WebSocket.

```bash
# Start Claude Code accessible from anywhere
vigo --tunnel ngrok claude --model sonnet

# Output:
# ✓ tmux session: claude-code
# ✓ Web server: http://localhost:3000
# ✓ ngrok tunnel: https://abc123.ngrok.io
# 
# Access URL: https://abc123.ngrok.io/t/x7k9m2...
```

## CLI Interface

```
vigo [vigo-options] claude [claude-args]
vigo [vigo-options] --attach <session>

Vigo Options:
  --port, -p <port>       Web server port (default: 3000)
  --session, -s <name>    tmux session name (default: claude-code)
  --tunnel, -t <type>     Auto-start tunnel: ngrok, cloudflared, none (default: none)
  --attach, -a <session>  Attach to existing tmux session (don't start claude)
  --help, -h              Show help

Examples:
  vigo claude                           # Basic: start claude in tmux + web server
  vigo --tunnel ngrok claude            # With ngrok tunnel
  vigo -p 8080 -s myproject claude      # Custom port and session
  vigo claude --model sonnet            # Pass args to claude
  vigo --attach myproject               # Attach to existing session
```

## Architecture

```mermaid
flowchart TB
    subgraph cli [vigo CLI]
        CLI[bin/vigo.js]
        CLI --> TMUX_MGR[tmux manager]
        CLI --> SERVER[web server]
        CLI --> TUNNEL[tunnel manager]
    end
    
    subgraph local [Local Processes]
        TMUX[tmux session]
        CLAUDE[claude CLI]
        TMUX_MGR --> TMUX
        TMUX --> CLAUDE
    end
    
    subgraph web [Web Layer]
        EXPRESS[Express :3000]
        WS[WebSocket]
        PTY[node-pty]
        SERVER --> EXPRESS
        SERVER --> WS
        WS <--> PTY
        PTY <-->|attach| TMUX
    end
    
    subgraph remote [Remote Access]
        NGROK[ngrok/cloudflared]
        BROWSER[Browser + xterm.js]
        TUNNEL --> NGROK
        NGROK <--> BROWSER
        EXPRESS --> BROWSER
        WS <--> BROWSER
    end
```

## Project Structure

```
vigo/
├── package.json              # dependencies + bin entry
├── bin/
│   └── vigo.js               # CLI entry point (#!/usr/bin/env node)
├── lib/
│   ├── cli.js                # Argument parsing
│   ├── tmux.js               # tmux session management
│   ├── server.js             # Express + WebSocket server
│   └── tunnel.js             # ngrok/cloudflared spawning
├── public/
│   ├── index.html            # Terminal UI
│   └── terminal.js           # xterm.js setup
└── README.md
```

## Implementation Details

### 1. CLI Entry Point (bin/vigo.js)

- Shebang for direct execution: `#!/usr/bin/env node`
- Parse arguments, separating vigo args from claude args
- Orchestrate: tmux → server → tunnel (if requested)
- Handle graceful shutdown (Ctrl+C kills tunnel, keeps tmux alive)

### 2. Argument Parsing (lib/cli.js)

```javascript
// vigo --port 8080 --tunnel ngrok claude --model sonnet --allowedTools Bash
// 
// Parsed as:
// vigoArgs = { port: 8080, tunnel: 'ngrok', session: 'claude-code' }
// claudeArgs = ['--model', 'sonnet', '--allowedTools', 'Bash']
```

- Split on `claude` keyword
- Everything before = vigo options
- Everything after = passed to claude CLI

### 3. tmux Manager (lib/tmux.js)

```javascript
// Check if session exists
tmux.hasSession(name)  // returns boolean

// Create new session running claude
tmux.newSession(name, ['claude', ...claudeArgs])

// For --attach mode: just verify session exists
```

Uses `child_process.execSync` for tmux commands.

### 4. Web Server (lib/server.js)

- Generate 32-byte secure token
- Serve static files from `public/`
- Validate token on all requests
- WebSocket endpoint spawns `tmux attach-session -t <name>`
- Bridge node-pty ↔ WebSocket
- Handle resize messages

### 5. Tunnel Manager (lib/tunnel.js)

```javascript
// Spawn ngrok and parse the public URL from stdout
const tunnel = await startTunnel('ngrok', port);
console.log(`Tunnel URL: ${tunnel.url}`);

// On exit, tunnel.kill() is called
```

- Spawn `ngrok http <port>` or `cloudflared tunnel --url http://localhost:<port>`
- Parse public URL from output
- Return URL for display

### 6. Frontend (public/index.html)

- Full-screen xterm.js terminal
- Dark aesthetic (deep black background, subtle glow)
- Load xterm.js + addons from CDN
- WebSocket connection to `/ws/:token`
- Auto-reconnect on disconnect
- Send resize events on window resize

## Token Security

- Generated once per `vigo` invocation
- 32 bytes from `crypto.randomBytes()` → 64 char hex
- Embedded in URL path: `/t/<token>`
- Required for both HTTP and WebSocket
- Printed to console on startup

## Usage Flow

```bash
# 1. Install globally (or use npx)
npm install -g .

# 2. Run vigo with Claude
vigo --tunnel ngrok claude --model sonnet

# 3. Output shows access URL
# ┌─────────────────────────────────────────────────┐
# │  vigo - Claude Code Web Terminal                │
# ├─────────────────────────────────────────────────┤
# │  tmux session:  claude-code                     │
# │  Local server:  http://localhost:3000           │
# │  Tunnel:        https://a1b2c3.ngrok.io         │
# │                                                 │
# │  Access URL:                                    │
# │  https://a1b2c3.ngrok.io/t/f8e2a1...           │
# └─────────────────────────────────────────────────┘

# 4. Open URL on phone/tablet - full Claude Code access!

# 5. Ctrl+C stops server + tunnel, tmux session persists
#    Re-attach later with: vigo --attach claude-code
```

## Dependencies

```json
{
  "name": "vigo",
  "version": "1.0.0",
  "type": "module",
  "bin": {
    "vigo": "./bin/vigo.js"
  },
  "dependencies": {
    "express": "^4.21.0",
    "ws": "^8.18.0",
    "node-pty": "^1.0.0"
  }
}
```

No build step. Frontend loads xterm.js from CDN.

---

## Future: Phase 2 - WebRTC P2P Mode

> **Status:** Planned for future implementation

### New CLI option

```bash
vigo --tunnel relay claude    # Use self-hosted WebRTC relay
```

### Architecture

```mermaid
sequenceDiagram
    participant Local as vigo (local)
    participant Signal as Railway Signaling Server
    participant Browser as Mobile Browser
    
    Local->>Signal: Register session
    Browser->>Signal: Request connection
    Signal-->>Local: SDP offer
    Local-->>Signal: SDP answer
    Note over Local,Browser: WebRTC DataChannel P2P
    Browser<-->Local: Direct terminal stream
```

### Components to add

1. **Signaling server** (new repo, deploy to Railway)
2. **WebRTC module** in vigo (`lib/webrtc.js`)
3. **Frontend WebRTC client** 

### Benefits

- No ngrok dependency
- Lower latency (direct P2P)
- Free Railway tier for signaling
