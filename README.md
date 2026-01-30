# vigo

Stream Claude Code to the web - run Claude remotely from any device.

**vigo** wraps Claude Code in a tmux session and streams it to your browser via WebSocket, letting you access your Claude Code session from your phone, tablet, or any browser.

## Quick Start

```bash
# Install dependencies
npm install

# Install globally (optional)
npm link

# Start Claude Code with web access
vigo claude

# Or with ngrok tunnel for remote access
vigo --tunnel ngrok claude
```

## Requirements

- **Node.js** 18+
- **tmux** installed and in PATH
- **Claude Code CLI** installed (`claude` command)
- **ngrok** or **cloudflared** (optional, for tunneling)

### Installing tmux

```bash
# macOS
brew install tmux

# Ubuntu/Debian
sudo apt install tmux

# Arch Linux
sudo pacman -S tmux
```

### Installing ngrok (optional)

```bash
# macOS
brew install ngrok

# Or download from https://ngrok.com/download
```

## Usage

```
vigo [options] claude [claude-args]
vigo [options] --attach <session>

Options:
  --port, -p <port>         Web server port (default: 3000, auto-selects if busy)
  --session, -s <name>      tmux session name (default: claude-code)
  --tunnel, -t <type>       Auto-start tunnel: ngrok, cloudflared, none (default: none)
  --attach, -a <session>    Attach to existing tmux session
  --password, -P <pass>     Custom password (default: auto-generated 6-char)
  --timeout, -T <mins>      Lock screen after inactivity (default: 15, 0=disabled)
  --exit-timeout, -E <mins> Exit session after inactivity (default: 30, 0=disabled)
  --help, -h                Show help
  --version, -v             Show version
```

### Examples

```bash
# Basic: start Claude in tmux + web server (local access only)
vigo claude

# With ngrok tunnel for remote access
vigo --tunnel ngrok claude

# Custom port and session name
vigo -p 8080 -s myproject claude

# Pass arguments to Claude
vigo claude --model sonnet

# Attach to an existing tmux session
vigo --attach myproject

# Run multiple sessions (ports auto-selected)
vigo -s project-a claude    # Gets port 3000
vigo -s project-b claude    # Gets port 3001 (auto)
vigo -s project-c claude    # Gets port 3002 (auto)

# Custom password
vigo -P mypass123 claude

# Longer timeout for long-running sessions
vigo -T 30 -E 60 claude     # 30min lock, 60min exit

# Disable timeouts entirely
vigo -T 0 -E 0 claude
```

## How It Works

1. **vigo** creates a tmux session and runs `claude` inside it
2. A local web server starts, serving an xterm.js terminal
3. The server attaches to the tmux session via node-pty
4. Your browser connects via WebSocket for real-time terminal streaming
5. (Optional) ngrok/cloudflared creates a public tunnel for remote access

```
┌────────────────────────────────────────┐
│  vigo - Claude Code Web Terminal       │
├────────────────────────────────────────┤
│  Session:  claude-code                 │
│  Local:    http://localhost:3000       │
│  Tunnel:   https://abc123.ngrok.io     │
│  Password: Xk7mNp                      │
│  Timeout:  lock:15min exit:30min       │
└────────────────────────────────────────┘

Access URL:
  https://abc123.ngrok.io/t/a1b2c3d4...
```

## Security

vigo uses multiple layers of security:

1. **URL Token** - A random 32-character token in the URL path (`/t/<token>`)
2. **Password** - A 6-character alphanumeric password (or custom password via `-P`)
3. **Session Lock** - Screen locks after 15 minutes of inactivity (configurable)
4. **Auto Exit** - Session terminates after 30 minutes of total inactivity (configurable)

**Security features:**
- Token required in URL (403 Forbidden without it)
- Password required before terminal access
- Password uses unambiguous characters (no 0/O, 1/l/I)
- Lock screen requires re-entering password after inactivity
- Session auto-terminates and kills tmux after extended inactivity
- HTTPS via ngrok (encrypted in transit)

**Recommendations:**
- Use HTTPS (ngrok provides this automatically)
- Don't share your access URL or password publicly
- Use strong custom passwords for sensitive sessions
- Keep default timeouts enabled for security

## Session Timeouts

vigo has two timeout mechanisms for long-running sessions:

### Lock Timeout (default: 15 minutes)
After 15 minutes of no interaction (mouse movement, typing, etc.), the session locks and requires password re-entry. The WebSocket connection stays open, so you don't lose any terminal state.

### Exit Timeout (default: 30 minutes)
After 30 minutes of total inactivity (no user login or interaction), the session completely terminates:
- The tmux session is killed
- Claude Code is stopped
- The server exits

Disable with `-T 0 -E 0` if you need unattended long-running sessions.

## Browser Notifications

vigo can send browser notifications when:
- Claude Code is waiting for input
- The WebSocket connection is lost

Notifications are only sent when the browser tab is not active. Allow notifications when prompted for the best experience.

## Auto Port Selection

If the default port (3000) or your specified port is already in use, vigo automatically finds the next available port:

```
⚠ Port 3000 in use, using port 3001 instead
```

This allows running multiple vigo sessions simultaneously without manual port management.

## Session Persistence

When you press `Ctrl+C`:
- The web server stops
- The tunnel closes
- **The tmux session keeps running!**

Re-attach later:

```bash
# Via vigo
vigo --attach claude-code

# Or directly with tmux
tmux attach -t claude-code
```

## Troubleshooting

### "tmux: command not found"

Install tmux (see Requirements section above).

### "claude: command not found"

Make sure Claude Code CLI is installed and in your PATH:

```bash
# Check if claude is available
which claude
```

### "posix_spawnp failed" error

This can happen if node-pty's spawn-helper isn't executable. Fix with:

```bash
chmod +x node_modules/node-pty/prebuilds/darwin-*/spawn-helper
```

Or reinstall dependencies:

```bash
rm -rf node_modules && npm install
```

### ngrok authentication error

Sign up at [ngrok.com](https://ngrok.com) and authenticate:

```bash
ngrok config add-authtoken YOUR_TOKEN
```

### WebSocket connection fails

- Check that the server is running
- Ensure the URL includes the correct token
- If using a tunnel, make sure it's still active

### Terminal looks broken / garbled

Try resizing your browser window to trigger a terminal resize.

## Development

```bash
# Run without installing globally
node bin/vigo.js claude

# Watch for changes (requires nodemon)
npx nodemon bin/vigo.js claude
```

## License

MIT
