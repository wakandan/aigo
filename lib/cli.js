/**
 * Parse command line arguments, separating vigo args from claude args
 * 
 * Example: vigo --port 8080 --tunnel ngrok claude --model sonnet
 * Returns: 
 *   vigoArgs: { port: 8080, tunnel: 'ngrok' }
 *   claudeArgs: ['--model', 'sonnet']
 */
export function parseArgs(args) {
  const vigoArgs = {
    port: null,
    session: null,
    tunnel: null,
    attach: null,
    password: null,
    timeout: null,        // Lock screen timeout in minutes (default: 15)
    exitTimeout: null,    // Exit after inactivity in minutes (default: 30)
    help: false,
    version: false
  };
  
  let claudeArgs = [];
  let i = 0;
  let foundClaude = false;
  
  while (i < args.length) {
    const arg = args[i];
    
    // Once we hit 'claude', everything after is claude args
    if (arg === 'claude') {
      foundClaude = true;
      claudeArgs = args.slice(i + 1);
      break;
    }
    
    // Parse vigo options
    if (arg === '--port' || arg === '-p') {
      vigoArgs.port = parseInt(args[++i], 10);
    } else if (arg === '--session' || arg === '-s') {
      vigoArgs.session = args[++i];
    } else if (arg === '--tunnel' || arg === '-t') {
      vigoArgs.tunnel = args[++i];
    } else if (arg === '--attach' || arg === '-a') {
      const next = args[i + 1];
      // Check if next arg is a session name (not another flag)
      if (next && !next.startsWith('-')) {
        vigoArgs.attach = args[++i];
      } else {
        vigoArgs.attach = true; // Use default session name
      }
    } else if (arg === '--password' || arg === '-P') {
      vigoArgs.password = args[++i];
    } else if (arg === '--timeout' || arg === '-T') {
      vigoArgs.timeout = parseInt(args[++i], 10);
    } else if (arg === '--exit-timeout' || arg === '-E') {
      vigoArgs.exitTimeout = parseInt(args[++i], 10);
    } else if (arg === '--help' || arg === '-h') {
      vigoArgs.help = true;
    } else if (arg === '--version' || arg === '-v') {
      vigoArgs.version = true;
    }
    
    i++;
  }
  
  return { vigoArgs, claudeArgs, foundClaude };
}
