import { execSync, spawn } from 'child_process';

/**
 * Check if tmux is installed
 */
export function isTmuxInstalled() {
  try {
    execSync('which tmux', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if a tmux session exists
 */
export function hasSession(name) {
  try {
    execSync(`tmux has-session -t ${name} 2>/dev/null`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a new tmux session running claude with the given args
 */
export function createSession(name, claudeArgs = []) {
  const claudeCmd = ['claude', ...claudeArgs].join(' ');
  
  try {
    // Create detached tmux session running claude
    execSync(`tmux new-session -d -s ${name} '${claudeCmd}'`, {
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
  try {
    execSync(`tmux kill-session -t ${name} 2>/dev/null`);
    return true;
  } catch {
    return false;
  }
}

/**
 * List all tmux sessions
 */
export function listSessions() {
  try {
    const output = execSync('tmux list-sessions -F "#{session_name}"', {
      encoding: 'utf-8'
    });
    return output.trim().split('\n').filter(Boolean);
  } catch {
    return [];
  }
}
