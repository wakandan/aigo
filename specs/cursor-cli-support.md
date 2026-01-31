# Cursor CLI Support for aigo

## Overview

Add support for Cursor Agent CLI alongside Claude Code, allowing aigo to stream either tool to a browser via WebSocket. This enables users with Cursor subscriptions to access Cursor's AI features remotely.

## Architecture Comparison

```mermaid
flowchart TB
    subgraph current [Current: Claude Code]
        aigo1[aigo] --> tmux1[tmux session]
        tmux1 --> claude[claude CLI]
        claude --> ws1[WebSocket]
        ws1 --> browser1[Browser xterm.js]
    end
    
    subgraph new [New: Cursor Agent]
        aigo2[aigo] --> tmux2[tmux session]
        tmux2 --> agent[agent CLI]
        agent --> ws2[WebSocket]
        ws2 --> browser2[Browser xterm.js]
    end
```

The architecture is nearly identical - both are CLI-based terminal applications that can run in tmux.

## Technical Feasibility: HIGH

Cursor Agent CLI is architecturally similar to Claude Code:

- Both are terminal-based interactive CLI applications
- Both support conversational sessions (`agent` vs `claude`)
- Both can run headless in any terminal environment

## Key Differences to Handle

| Aspect | Claude Code | Cursor Agent |
|--------|-------------|--------------|
| Command | `claude` | `agent` |
| Install | npm/standalone | `curl https://cursor.com/install -fsS \| bash` |
| Auth | Claude API key / OAuth | Browser login or `CURSOR_API_KEY` |
| Models | Claude models | Multiple models (GPT-5, Claude, etc.) via subscription |

## Implementation Changes

### 1. CLI Argument Parsing ([lib/cli.js](lib/cli.js))

Add detection for `cursor` or `agent` command in addition to `claude`:

```javascript
// Current: looks for 'claude' keyword
if (arg === 'claude') { ... }

// New: also detect 'cursor' or 'agent'  
if (arg === 'claude' || arg === 'cursor' || arg === 'agent') { ... }
```

### 2. Session Management ([lib/tmux.js](lib/tmux.js))

Generalize `createSession` to accept any command:

```javascript
// Current
export function createSession(name, claudeArgs = []) {
  const claudeCmd = ['claude', ...claudeArgs].join(' ');
  // ...
}

// New: Parameterize the command
export function createSession(name, command, args = []) {
  const cmd = [command, ...args].join(' ');
  // ...
}
```

### 3. Default Session Names

- Claude sessions: `claude-code` (unchanged)
- Cursor sessions: `cursor-agent` (new default)

### 4. Binary Detection

Add Cursor CLI detection similar to tmux detection:

```javascript
export function getCursorAgentPath() {
  try {
    return execSync('which agent', { encoding: 'utf-8' }).trim();
  } catch { return null; }
}
```

## Authentication Considerations

**For Cursor CLI:**

1. **Browser login (recommended for interactive)**: User runs `agent login` before starting aigo
2. **API key (for headless/automation)**: Set `CURSOR_API_KEY` environment variable

aigo should:

- Check if authentication is configured before starting
- Provide clear error messages if not authenticated
- Document the authentication flow in README

## Usage Examples

```bash
# Start Claude Code (existing)
aigo claude

# Start Cursor Agent (new)
aigo cursor
# or
aigo agent

# With tunnel for remote access
aigo --tunnel ngrok cursor

# Pass arguments to Cursor Agent
aigo cursor --model gpt-5
```

## Requirements Update

Add to README:

- **Cursor CLI** installed (`agent` command) - for Cursor support
- Install via: `curl https://cursor.com/install -fsS | bash`
- Authenticate via: `agent login`

## Files Modified

1. [lib/cli.js](lib/cli.js) - Add cursor/agent command detection
2. [lib/tmux.js](lib/tmux.js) - Generalize command execution
3. [bin/aigo.js](bin/aigo.js) - Update startup logic for both tools
4. [README.md](README.md) - Document Cursor support
5. [lib/cursor.js](lib/cursor.js) - Cursor-specific utilities
