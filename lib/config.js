/**
 * aigo configuration
 * 
 * Edit these values to customize aigo's default behavior.
 */

export const config = {
  // ============================================
  // Server Settings
  // ============================================
  
  /** Default web server port (auto-selects next available if busy) */
  defaultPort: 3000,
  
  /** Default tunnel type: 'ngrok', 'cloudflared', or 'none' */
  defaultTunnel: 'ngrok',
  
  // ============================================
  // Session Timeouts
  // ============================================
  
  /** 
   * Lock screen timeout in minutes (0 = disabled)
   * After this period of inactivity, the session locks and requires password re-entry
   * Default: 0 (disabled) for persistent sessions
   */
  lockTimeout: 0,
  
  /** 
   * Exit timeout in minutes (0 = disabled)
   * After this period of total inactivity, the session terminates completely
   * Default: 0 (disabled) for persistent sessions
   */
  exitTimeout: 0,
  
  // ============================================
  // Tool Configurations
  // ============================================
  
  tools: {
    claude: {
      name: 'Claude Code',
      command: 'claude',
      defaultSession: 'claude-code'
    },
    cursor: {
      name: 'Cursor Agent',
      command: 'agent',
      defaultSession: 'cursor-agent'
    }
  },
  
  /** Default tool when none specified */
  defaultTool: 'claude',
  
  // ============================================
  // Security Settings
  // ============================================
  
  /** Length of auto-generated password */
  passwordLength: 6,
  
  /** Characters used for auto-generated passwords (no ambiguous chars like 0/O, 1/l/I) */
  passwordChars: 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789',
  
  /** Length of URL token (in bytes, will be hex encoded = 2x chars) */
  tokenBytes: 2,
  
  // ============================================
  // Reconnection Settings
  // ============================================
  
  /** Maximum reconnection attempts before giving up */
  maxReconnectAttempts: 10,
  
  /** Base delay between reconnection attempts (ms) */
  reconnectDelay: 2000,
  
  // ============================================
  // Brute-Force Protection
  // ============================================
  
  /** Maximum auth attempts before locking out the IP */
  maxAuthAttempts: 10,
  
  /** Start progressive delays after this many failures */
  authDelayThreshold: 5,
  
  /** Base delay in ms (doubles each attempt after threshold) */
  authBaseDelayMs: 1000,
  
  /** Lockout duration in minutes after max attempts reached */
  authLockoutMins: 15
};

export default config;
