import { execSync, spawn } from 'child_process';

// Cache the tmux path
let tmuxPath = null;

/**
 * Get the full path to tmux binary
 */
export function getTmuxPath() {
  if (tmuxPath) return tmuxPath;
  
  try {
    tmuxPath = execSync('which tmux', { encoding: 'utf-8' }).trim();
    return tmuxPath;
  } catch {
    return null;
  }
}

/**
 * Check if tmux is installed
 */
export function isTmuxInstalled() {
  return getTmuxPath() !== null;
}

/**
 * Check if a tmux session exists
 */
export function hasSession(name) {
  const tmuxBin = getTmuxPath() || 'tmux';
  try {
    execSync(`${tmuxBin} has-session -t ${name} 2>/dev/null`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a new tmux session running claude with the given args
 */
export function createSession(name, claudeArgs = []) {
  const tmuxBin = getTmuxPath() || 'tmux';
  const claudeCmd = ['claude', ...claudeArgs].join(' ');
  
  try {
    // Create detached tmux session running claude
    execSync(`${tmuxBin} new-session -d -s ${name} '${claudeCmd}'`, {
      stdio: 'inherit'
    });
  } catch (err) {
    throw new Error(`Failed to create tmux session: ${err.message}`);
  }
}

/**
 * Kill a tmux session
 */
export function killSession(name) {
  const tmuxBin = getTmuxPath() || 'tmux';
  try {
    execSync(`${tmuxBin} kill-session -t ${name} 2>/dev/null`);
    return true;
  } catch {
    return false;
  }
}

/**
 * List all tmux sessions
 */
export function listSessions() {
  const tmuxBin = getTmuxPath() || 'tmux';
  try {
    const output = execSync(`${tmuxBin} list-sessions -F "#{session_name}"`, {
      encoding: 'utf-8'
    });
    return output.trim().split('\n').filter(Boolean);
  } catch {
    return [];
  }
}
