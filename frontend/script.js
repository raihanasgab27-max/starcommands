/**
 * StarCommands Cloud Console — Frontend Controller
 */

// Menentukan URL API secara dinamis (localhost vs domain produksi)
const API_BASE = window.location.hostname.includes('localhost') || window.location.hostname.includes('127.0.0.1')
    ? 'http://localhost:8080'
    : 'https://server-star.realmhost.fun';

// State
let token = localStorage.getItem('star_token') || null;
let statusInterval = null;
let responsePollInterval = null;
let cmdHistory = JSON.parse(localStorage.getItem('star_cmd_history') || '[]');
let historyIndex = -1;
let cooldownActive = false;

// DOM Elements
const loginScreen = document.getElementById('login-screen');
const consoleScreen = document.getElementById('console-screen');
const loginForm = document.getElementById('login-form');
const usernameInput = document.getElementById('username-input');
const passwordInput = document.getElementById('password-input');
const catInput = document.getElementById('cat-input');
const btnLogin = document.getElementById('btn-login');
const loginError = document.getElementById('login-error');
const btnLogout = document.getElementById('btn-logout');

const serverStatus = document.getElementById('server-status');
const infoStatus = document.getElementById('info-status');
const infoSession = document.getElementById('info-session');
const commandInput = document.getElementById('command-input');
const btnSend = document.getElementById('btn-send');
const consoleOutput = document.getElementById('console-output');
const btnClear = document.getElementById('btn-clear');
const cooldownOverlay = document.getElementById('cooldown-overlay');
const cooldownText = document.getElementById('cooldown-text');

// Init
document.addEventListener('DOMContentLoaded', init);

async function init() {
    setupEventListeners();
    
    if (token) {
        showLoader();
        const valid = await verifyToken();
        hideLoader();
        if (valid) {
            transitionToConsole();
        } else {
            logout();
        }
    }
}

function setupEventListeners() {
    loginForm.addEventListener('submit', handleLogin);
    btnLogout.addEventListener('click', logout);
    btnClear.addEventListener('click', () => {
        consoleOutput.innerHTML = '';
        appendSystemLine('Konsol dibersihkan.');
    });
    
    // Command input events
    commandInput.addEventListener('keydown', handleCommandKeydown);
    btnSend.addEventListener('click', submitCommand);
    
    // Quick command buttons
    document.querySelectorAll('.quick-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (cooldownActive) return;
            const cmd = btn.getAttribute('data-cmd');
            commandInput.value = cmd;
            submitCommand();
        });
    });
}

// ======= AUTHENTICATION =======

async function verifyToken() {
    try {
        const res = await fetch(`${API_BASE}/api/verify`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        return data.valid === true;
    } catch (err) {
        console.error('Koneksi ke backend gagal:', err);
        return false;
    }
}

async function handleLogin(e) {
    e.preventDefault();
    showLoader();
    loginError.textContent = '';
    
    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const catName = catInput.value.trim();
    
    try {
        const res = await fetch(`${API_BASE}/api/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password, catName })
        });
        
        const data = await res.json();
        
        if (res.ok && data.token) {
            token = data.token;
            localStorage.setItem('star_token', token);
            transitionToConsole();
            passwordInput.value = '';
            catInput.value = '';
        } else {
            loginError.textContent = data.error || 'Username, password, atau nama kucing salah!';
        }
    } catch (err) {
        loginError.textContent = 'Gagal terhubung ke backend server BE!';
        console.error(err);
    } finally {
        hideLoader();
    }
}

function transitionToConsole() {
    loginScreen.classList.remove('active');
    consoleScreen.classList.add('active');
    
    // Set UI Info
    infoSession.textContent = 'Aktif';
    document.getElementById('info-be-host').textContent = API_BASE.replace('https://', '').replace('http://', '');
    
    // Focus input
    setTimeout(() => commandInput.focus(), 100);
    
    // Start Polling Status
    pollServerStatus();
    statusInterval = setInterval(pollServerStatus, 3000);
}

async function logout() {
    clearInterval(statusInterval);
    clearInterval(responsePollInterval);
    
    if (token) {
        try {
            await fetch(`${API_BASE}/api/logout`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        } catch (e) {}
    }
    
    token = null;
    localStorage.removeItem('star_token');
    
    loginScreen.classList.add('active');
    consoleScreen.classList.remove('active');
}

function showLoader() {
    btnLogin.querySelector('.btn-text').style.display = 'none';
    btnLogin.querySelector('.btn-loader').style.display = 'inline-block';
    btnLogin.disabled = true;
}

function hideLoader() {
    btnLogin.querySelector('.btn-text').style.display = 'inline';
    btnLogin.querySelector('.btn-loader').style.display = 'none';
    btnLogin.disabled = false;
}

// ======= POLLING & REFRESH STATUS =======

async function pollServerStatus() {
    if (!token) return;
    try {
        const res = await fetch(`${API_BASE}/api/status`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (res.status === 401) {
            logout();
            return;
        }
        
        const data = await res.json();
        const dot = serverStatus.querySelector('.status-dot');
        const text = serverStatus.querySelector('.status-text');
        
        if (data.online) {
            dot.className = 'status-dot online';
            text.textContent = 'Minecraft Online';
        } else {
            dot.className = 'status-dot offline';
            text.textContent = 'Minecraft Offline';
        }
    } catch (err) {
        const dot = serverStatus.querySelector('.status-dot');
        const text = serverStatus.querySelector('.status-text');
        dot.className = 'status-dot offline';
        text.textContent = 'BE Server Down';
    }
}

// ======= TERMINAL LOGIC =======

function handleCommandKeydown(e) {
    if (e.key === 'Enter') {
        submitCommand();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (cmdHistory.length === 0) return;
        
        if (historyIndex === -1) {
            historyIndex = cmdHistory.length - 1;
        } else if (historyIndex > 0) {
            historyIndex--;
        }
        commandInput.value = cmdHistory[historyIndex];
    } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cmdHistory.length === 0) return;
        
        if (historyIndex !== -1) {
            if (historyIndex < cmdHistory.length - 1) {
                historyIndex++;
                commandInput.value = cmdHistory[historyIndex];
            } else {
                historyIndex = -1;
                commandInput.value = '';
            }
        }
    }
}

async function submitCommand() {
    if (cooldownActive || !token) return;
    
    const command = commandInput.value.trim();
    if (!command) return;
    
    // Add to history
    addToHistory(command);
    
    // Clear Input
    commandInput.value = '';
    
    // Log command in terminal
    appendCommandLine(command);
    
    // Trigger cooldown
    startCooldown();
    
    try {
        const res = await fetch(`${API_BASE}/api/command`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ command })
        });
        
        const data = await res.json();
        
        if (!res.ok) {
            appendErrorLine(`Gagal: ${data.error || 'Server error'}`);
            return;
        }
        
        // Start polling for the plugin response
        pollForResponse();
    } catch (err) {
        appendErrorLine(`Koneksi BE gagal: ${err.message}`);
    }
}

function addToHistory(cmd) {
    // Remove if already exists to push to front
    cmdHistory = cmdHistory.filter(c => c !== cmd);
    cmdHistory.push(cmd);
    if (cmdHistory.length > 50) cmdHistory.shift();
    
    localStorage.setItem('star_cmd_history', JSON.stringify(cmdHistory));
    historyIndex = -1;
}

// 3 Seconds Cooldown Flow
function startCooldown() {
    cooldownActive = true;
    cooldownOverlay.style.display = 'flex';
    commandInput.blur();
    
    let remaining = 3.0;
    cooldownText.textContent = `Cooldown: ${remaining.toFixed(1)}s`;
    
    const interval = setInterval(() => {
        remaining -= 0.1;
        if (remaining <= 0) {
            clearInterval(interval);
            cooldownOverlay.style.display = 'none';
            cooldownActive = false;
            commandInput.focus();
        } else {
            cooldownText.textContent = `Cooldown: ${remaining.toFixed(1)}s`;
        }
    }, 100);
}

// Response Polling Flow
function pollForResponse() {
    clearInterval(responsePollInterval);
    
    let attempts = 0;
    const maxAttempts = 16; // Poll for max 8 seconds (16 * 500ms)
    
    responsePollInterval = setInterval(async () => {
        attempts++;
        if (attempts > maxAttempts) {
            clearInterval(responsePollInterval);
            appendSystemLine('Waktu tunggu respon game server habis.');
            return;
        }
        
        try {
            const res = await fetch(`${API_BASE}/api/command/response`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();
            
            if (data.response !== null && data.response !== undefined) {
                clearInterval(responsePollInterval);
                appendResponseLine(data.response);
            }
        } catch (err) {
            console.error('Gagal mengambil respon command:', err);
        }
    }, 500);
}

// ======= TERMINAL LINE BUILDERS & MINECRAFT FORMATTING =======

function getTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `[${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}]`;
}

function appendCommandLine(text) {
    const line = document.createElement('div');
    line.className = 'console-line command';
    
    const prefix = document.createElement('span');
    prefix.className = 'line-prefix';
    prefix.textContent = getTimestamp();
    
    const content = document.createElement('span');
    content.textContent = `❯ ${text}`;
    
    line.appendChild(prefix);
    line.appendChild(content);
    
    consoleOutput.appendChild(line);
    scrollToBottom();
}

function appendSystemLine(text) {
    const line = document.createElement('div');
    line.className = 'console-line system';
    
    const prefix = document.createElement('span');
    prefix.className = 'line-prefix';
    prefix.textContent = getTimestamp();
    
    const content = document.createElement('span');
    content.textContent = `★ ${text}`;
    
    line.appendChild(prefix);
    line.appendChild(content);
    
    consoleOutput.appendChild(line);
    scrollToBottom();
}

function appendErrorLine(text) {
    const line = document.createElement('div');
    line.className = 'console-line error';
    
    const prefix = document.createElement('span');
    prefix.className = 'line-prefix';
    prefix.textContent = getTimestamp();
    
    const content = document.createElement('span');
    content.textContent = `⚠ ${text}`;
    
    line.appendChild(prefix);
    line.appendChild(content);
    
    consoleOutput.appendChild(line);
    scrollToBottom();
}

function appendResponseLine(rawText) {
    const cleanText = rawText.trim();
    if (!cleanText) return;
    
    // Pecah per line jika respon berisi linebreaks
    const lines = cleanText.split('\n');
    
    lines.forEach(textLine => {
        const line = document.createElement('div');
        line.className = 'console-line response';
        
        const prefix = document.createElement('span');
        prefix.className = 'line-prefix';
        prefix.textContent = getTimestamp();
        
        const content = document.createElement('span');
        // Parse Minecraft formatting codes (§) menjadi HTML yang berwarna
        content.innerHTML = parseMinecraftColors(textLine);
        
        line.appendChild(prefix);
        line.appendChild(content);
        
        consoleOutput.appendChild(line);
    });
    
    scrollToBottom();
}

function scrollToBottom() {
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
    
    // Batasi jumlah baris console biar gak lag (max 500)
    while (consoleOutput.children.length > 500) {
        consoleOutput.removeChild(consoleOutput.firstChild);
    }
}

// State-based parser untuk mengubah kode format warna Minecraft (§a, §c, dll) ke HTML span
function parseMinecraftColors(text) {
    if (!text) return '';
    
    // Escape HTML dasar untuk menghindari XSS
    let escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    
    const colorMap = {
        '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa',
        '4': '#aa0000', '5': '#aa00aa', '6': '#ffaa00', '7': '#aaaaaa',
        '8': '#555555', '9': '#5555ff', 'a': '#55ff55', 'b': '#55ffff',
        'c': '#ff5555', 'd': '#ff55ff', 'e': '#ffff55', 'f': '#ffffff'
    };
    
    const styleMap = {
        'l': 'font-weight: bold;',
        'm': 'text-decoration: line-through;',
        'n': 'text-decoration: underline;',
        'o': 'font-style: italic;'
    };

    let result = '';
    let parts = escaped.split('§');
    result += parts[0];

    let openSpans = 0;

    for (let i = 1; i < parts.length; i++) {
        let part = parts[i];
        if (part.length === 0) continue;
        
        let code = part.charAt(0).toLowerCase();
        let content = part.substring(1);

        if (colorMap[code]) {
            // Close all open spans
            while (openSpans > 0) {
                result += '</span>';
                openSpans--;
            }
            result += `<span style="color: ${colorMap[code]}">`;
            openSpans++;
        } else if (styleMap[code]) {
            result += `<span style="${styleMap[code]}">`;
            openSpans++;
        } else if (code === 'r') {
            // Reset style
            while (openSpans > 0) {
                result += '</span>';
                openSpans--;
            }
        } else {
            // Format tidak dikenal, print as-is
            result += '§' + part;
            continue;
        }
        result += content;
    }

    while (openSpans > 0) {
        result += '</span>';
        openSpans--;
    }

    return result;
}
