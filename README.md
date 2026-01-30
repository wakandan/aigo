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
  --port, -p <port>       Web server port (default: 3000)
  --session, -s <name>    tmux session name (default: claude-code)
  --tunnel, -t <type>     Auto-start tunnel: ngrok, cloudflared, none (default: none)
  --attach, -a <session>  Attach to existing tmux session
  --help, -h              Show help
  --version, -v           Show version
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
```

## How It Works

1. **vigo** creates a tmux session and runs `claude` inside it
2. A local web server starts, serving an xterm.js terminal
3. The server attaches to the tmux session via node-pty
4. Your browser connects via WebSocket for real-time terminal streaming
5. (Optional) ngrok/cloudflared creates a public tunnel for remote access

```
┌─────────────────────────────────────────────────────┐
│  vigo - Claude Code Web Terminal                    │
├─────────────────────────────────────────────────────┤
│  tmux session:  claude-code                         │
│  Local server:  http://localhost:3000               │
│  Tunnel:        https://abc123.ngrok.io             │
│                                                     │
│  Access URL:                                        │
│  https://abc123.ngrok.io/t/a1b2c3d4...             │
└─────────────────────────────────────────────────────┘
```

## Security

- A **random 64-character token** is generated on each run
- The token is required in the URL path (`/t/<token>`)
- Without the token, access is denied (403 Forbidden)
- The token is printed to your console - share it carefully!

**Recommendations:**
- Use HTTPS (ngrok provides this automatically)
- Don't share your access URL publicly
- Stop the server when not in use (`Ctrl+C`)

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
