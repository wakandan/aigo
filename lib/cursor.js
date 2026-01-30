import { execSync } from 'child_process';

// Cache the agent path
let agentPath = null;

/**
 * Get the full path to Cursor agent CLI binary
 */
export function getAgentPath() {
  if (agentPath) return agentPath;
  
  try {
    agentPath = execSync('which agent', { encoding: 'utf-8' }).trim();
    return agentPath;
  } catch {
    return null;
  }
}

/**
 * Check if Cursor agent CLI is installed
 */
export function isAgentInstalled() {
  return getAgentPath() !== null;
}

/**
 * Check if Cursor CLI is authenticated
 * Returns: { authenticated: boolean, message: string }
 */
export function checkAgentAuth() {
  const agentBin = getAgentPath();
  if (!agentBin) {
    return { 
      authenticated: false, 
      message: 'Cursor agent CLI is not installed' 
    };
  }
  
  try {
    // Try to check auth status
    const output = execSync(`${agentBin} status 2>&1`, { 
      encoding: 'utf-8',
      timeout: 10000
    });
    
    // Check for common authenticated patterns
    if (output.includes('logged in') || output.includes('authenticated')) {
      return { authenticated: true, message: 'Authenticated' };
    }
    
    return { 
      authenticated: false, 
      message: 'Not authenticated. Run: agent login' 
    };
  } catch (err) {
    // If CURSOR_API_KEY is set, assume authenticated
    if (process.env.CURSOR_API_KEY) {
      return { authenticated: true, message: 'Using CURSOR_API_KEY' };
    }
    
    return { 
      authenticated: false, 
      message: 'Unable to verify auth status. Try: agent login' 
    };
  }
}

/**
 * Get the command to run for Cursor CLI
 */
export function getAgentCommand() {
  return getAgentPath() || 'agent';
}
