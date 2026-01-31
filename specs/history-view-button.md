# History View Button for Mobile

## Problem
Terminal scrolling doesn't work well on mobile devices with TUI applications like Claude Code and Cursor Agent, making it difficult to view previous messages.

## Solution
Add a "History" button that opens a modal overlay displaying the terminal scrollback buffer captured directly from tmux using `tmux capture-pane`.

## Architecture

```mermaid
sequenceDiagram
    participant User
    participant Frontend as WebClient
    participant Server as Node Server
    participant Tmux

    User->>Frontend: Clicks History button
    Frontend->>Server: WebSocket message type: "capture_history"
    Server->>Tmux: capture-pane -t session:0 -p -S - -E -
    Tmux-->>Server: Scrollback buffer text
    Server-->>Frontend: WebSocket message type: "history_data"
    Frontend->>User: Shows modal with scrollable history
```

## Implementation

### 1. Backend - Add history capture endpoint ([lib/server.js](lib/server.js))

Add a new WebSocket message handler for `capture_history` that runs:
```bash
tmux capture-pane -t <session>:0 -p -S - -E -
```

This captures the entire scrollback buffer (tested and confirmed working - returns all terminal output including Claude/Cursor responses).

### 2. Frontend - Add History button ([public/index.html](public/index.html))

Add a new mobile button styled like the existing controls:
- Button label: "History"
- Color: Use a distinct color (cyan `#00ffff`)
- Position: Add to the existing mobile controls row

### 3. Frontend - Add modal overlay ([public/index.html](public/index.html))

Create a fullscreen modal that:
- Has a dark background matching the terminal theme
- Contains a scrollable text area with monospace font
- Has a "Close" button at the top
- Strips ANSI escape codes for clean display

### 4. Frontend - Handle history messages ([public/terminal.js](public/terminal.js))

- Send `capture_history` request when History button is clicked
- Receive `history_data` response and display in modal
- Strip ANSI escape codes for readable plain text display

## Key Files Modified
- [lib/server.js](lib/server.js) - Add tmux capture-pane handler
- [public/index.html](public/index.html) - Add History button and modal HTML/CSS
- [public/terminal.js](public/terminal.js) - Add click handler and modal logic
- [README.md](README.md) - Document the new History feature

## Status: Completed
