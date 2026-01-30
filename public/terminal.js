/**
 * vigo terminal client
 * Connects to the WebSocket server and renders the terminal
 */

(function() {
  'use strict';
  
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  
  function init() {
    // Extract token from URL path: /t/:token
    const pathParts = window.location.pathname.split('/');
    const tokenIndex = pathParts.indexOf('t') + 1;
    const token = pathParts[tokenIndex];
    
    if (!token) {
      document.body.innerHTML = '<div style="color: #ff4444; padding: 20px;">Error: Invalid URL. Token not found.</div>';
      return;
    }
    
    // Check if xterm.js is loaded
    if (typeof Terminal === 'undefined') {
      document.body.innerHTML = '<div style="color: #ff4444; padding: 20px;">Error: Terminal library failed to load. Please refresh.</div>';
      console.error('Terminal (xterm.js) is not defined. Check CDN script loading.');
      return;
    }
    
    // DOM elements
    const terminalEl = document.getElementById('terminal');
    const statusEl = document.getElementById('status');
    const statusText = statusEl.querySelector('.text');
    const overlay = document.getElementById('reconnect-overlay');
    const overlayMessage = overlay.querySelector('.message');
    const reconnectBtn = document.getElementById('reconnect-btn');
    const authOverlay = document.getElementById('auth-overlay');
    const passwordInput = document.getElementById('password-input');
    const authBtn = document.getElementById('auth-btn');
    const authError = document.getElementById('auth-error');
    
    // Terminal setup
    const terminal = new Terminal({
      theme: {
        background: '#0a0a0f',
        foreground: '#e0e0e0',
        cursor: '#00ff88',
        cursorAccent: '#0a0a0f',
        selectionBackground: 'rgba(0, 255, 136, 0.3)',
        black: '#1a1a25',
        red: '#ff5555',
        green: '#00ff88',
        yellow: '#ffaa00',
        blue: '#66aaff',
        magenta: '#ff79c6',
        cyan: '#00ffff',
        white: '#e0e0e0',
        brightBlack: '#555555',
        brightRed: '#ff6e6e',
        brightGreen: '#69ff94',
        brightYellow: '#ffffa5',
        brightBlue: '#d6acff',
        brightMagenta: '#ff92df',
        brightCyan: '#a4ffff',
        brightWhite: '#ffffff'
      },
      fontFamily: '"SF Mono", "Fira Code", "JetBrains Mono", "Cascadia Code", Menlo, Monaco, monospace',
      fontSize: 14,
      lineHeight: 1.2,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 10000,
      allowProposedApi: true
    });
    
    // Load addons (check for different possible global names)
    const FitAddonClass = window.FitAddon?.FitAddon || window.FitAddon;
    const WebLinksAddonClass = window.WebLinksAddon?.WebLinksAddon || window.WebLinksAddon;
    
    let fitAddon = null;
    if (FitAddonClass) {
      fitAddon = new FitAddonClass();
      terminal.loadAddon(fitAddon);
    } else {
      console.warn('FitAddon not available');
    }
    
    if (WebLinksAddonClass) {
      const webLinksAddon = new WebLinksAddonClass();
      terminal.loadAddon(webLinksAddon);
    }
    
    // Open terminal in DOM
    terminal.open(terminalEl);
    if (fitAddon) {
      fitAddon.fit();
    }
    
    // WebSocket connection
    let ws = null;
    let reconnectAttempts = 0;
    let reconnectTimer = null;
    let authenticated = false;
    let savedPassword = null;
    const MAX_RECONNECT_ATTEMPTS = 10;
    const RECONNECT_DELAY = 2000;
    
    function showAuth() {
      authOverlay.classList.add('visible');
      authError.textContent = '';
      passwordInput.value = '';
      passwordInput.focus();
    }
    
    function hideAuth() {
      authOverlay.classList.remove('visible');
    }
    
    function submitPassword() {
      const pwd = passwordInput.value.trim();
      if (pwd.length !== 6) {
        authError.textContent = 'Password must be 6 characters';
        return;
      }
      authError.textContent = '';
      savedPassword = pwd;
      
      // Send auth message with terminal dimensions
      const dimensions = fitAddon ? fitAddon.proposeDimensions() : { cols: 80, rows: 24 };
      ws.send(JSON.stringify({
        type: 'auth',
        password: pwd,
        cols: dimensions?.cols || 80,
        rows: dimensions?.rows || 24
      }));
    }
    
    // Auth button and enter key
    authBtn.addEventListener('click', submitPassword);
    passwordInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') submitPassword();
    });
    
    function setStatus(status, text) {
      statusEl.className = status;
      statusText.textContent = text;
    }
    
    function showOverlay(show, message = '', showButton = false) {
      if (show) {
        overlay.classList.add('visible');
        overlayMessage.textContent = message;
        reconnectBtn.style.display = showButton ? 'block' : 'none';
      } else {
        overlay.classList.remove('visible');
      }
    }
    
    function connect() {
      // Build WebSocket URL
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/${token}`;
      
      setStatus('connecting', 'Connecting...');
      
      try {
        ws = new WebSocket(wsUrl);
      } catch (err) {
        console.error('Failed to create WebSocket:', err);
        setStatus('disconnected', 'Connection failed');
        scheduleReconnect();
        return;
      }
      
      ws.onopen = () => {
        console.log('WebSocket connected');
        setStatus('connecting', 'Authenticating...');
        showOverlay(false);
        reconnectAttempts = 0;
        // Don't send resize yet - wait for auth
      };
      
      ws.onmessage = (event) => {
        const data = event.data;
        
        // Check for JSON control messages
        if (data.startsWith('{')) {
          try {
            const msg = JSON.parse(data);
            
            if (msg.type === 'auth_required') {
              // Show password prompt (or auto-submit if we have saved password)
              if (savedPassword) {
                const dimensions = fitAddon ? fitAddon.proposeDimensions() : { cols: 80, rows: 24 };
                ws.send(JSON.stringify({
                  type: 'auth',
                  password: savedPassword,
                  cols: dimensions?.cols || 80,
                  rows: dimensions?.rows || 24
                }));
              } else {
                showAuth();
              }
              return;
            }
            
            if (msg.type === 'auth_success') {
              authenticated = true;
              hideAuth();
              setStatus('connected', 'Connected');
              terminal.focus();
              return;
            }
            
            if (msg.type === 'auth_failed') {
              authError.textContent = 'Invalid password';
              savedPassword = null;
              passwordInput.value = '';
              passwordInput.focus();
              return;
            }
          } catch {
            // Not JSON, treat as terminal data
          }
        }
        
        // Write terminal data
        terminal.write(data);
      };
      
      ws.onclose = (event) => {
        console.log('WebSocket closed:', event.code, event.reason);
        setStatus('disconnected', 'Disconnected');
        authenticated = false;
        hideAuth();
        
        if (event.code !== 1000) {
          // Abnormal close, try to reconnect
          scheduleReconnect();
        } else {
          showOverlay(true, 'Session ended.', true);
        }
      };
      
      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };
    }
    
    function scheduleReconnect() {
      if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        showOverlay(true, 'Connection failed. Please check your network.', true);
        return;
      }
      
      reconnectAttempts++;
      const delay = RECONNECT_DELAY * Math.min(reconnectAttempts, 5);
      
      showOverlay(true, `Reconnecting in ${delay / 1000}s... (attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);
      
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        showOverlay(true, 'Reconnecting...');
        connect();
      }, delay);
    }
    
    function sendResize() {
      if (ws && ws.readyState === WebSocket.OPEN && fitAddon) {
        const dimensions = fitAddon.proposeDimensions();
        if (dimensions) {
          ws.send(JSON.stringify({
            type: 'resize',
            cols: dimensions.cols,
            rows: dimensions.rows
          }));
        }
      }
    }
    
    // Handle terminal input
    terminal.onData((data) => {
      if (ws && ws.readyState === WebSocket.OPEN && authenticated) {
        ws.send(data);
      }
    });
    
    // Handle window resize
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (fitAddon) {
          fitAddon.fit();
        }
        sendResize();
      }, 100);
    });
    
    // Handle terminal resize
    terminal.onResize(({ cols, rows }) => {
      if (ws && ws.readyState === WebSocket.OPEN && authenticated) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });
    
    // Reconnect button handler
    reconnectBtn.addEventListener('click', () => {
      reconnectAttempts = 0;
      showOverlay(true, 'Connecting...');
      connect();
    });
    
    // Prevent default touch behaviors that interfere with terminal
    document.addEventListener('touchmove', (e) => {
      if (e.target.closest('#terminal')) {
        // Allow scrolling in terminal
      }
    }, { passive: true });
    
    // Handle visibility change - reconnect when tab becomes visible
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          reconnectAttempts = 0;
          connect();
        }
      }
    });
    
    // Mobile keyboard handling
    if (terminal.textarea) {
      terminal.textarea.addEventListener('focus', () => {
        // Scroll terminal into view on mobile when keyboard appears
        setTimeout(() => {
          terminalEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }, 300);
      });
    }
    
    // Initial connection
    connect();
    
    // Expose for debugging
    window.vigoTerminal = {
      terminal,
      fitAddon,
      reconnect: () => {
        reconnectAttempts = 0;
        if (ws) ws.close();
        connect();
      }
    };
  }
})();
