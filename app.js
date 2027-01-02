const API_URL = 'https://script.google.com/macros/s/AKfycbwWffrwgCbxM1Ox6ujhcD78qx19vmsLYsl7Try2HdeFqkZ2aUk8EJhQMrcArBX_NMKF/exec';

const pdfModal = document.getElementById('pdfModal');
const pdfIframe = document.getElementById('pdfIframe');
const pdfTitle = document.getElementById('pdfTitle');
const pdfLoader = document.getElementById('pdfLoader');

// Sidebar Logic
const menuToggle = document.getElementById('menuToggle');
const sidebar = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');

if (menuToggle) {
    menuToggle.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        sidebarOverlay.classList.toggle('active');
    });
}

if (sidebarOverlay) {
    sidebarOverlay.addEventListener('click', () => {
        sidebar.classList.remove('open');
        sidebarOverlay.classList.remove('active');
    });
}

// Desktop sidebar collapse/expand
const sidebarCollapseBtn = document.getElementById('sidebarCollapseBtn');
const sidebarExpandBtn = document.getElementById('sidebarExpandBtn');

function setSidebarCollapsed(collapsed) {
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    localStorage.setItem('sidebarCollapsed', collapsed ? '1' : '0');
}

if (sidebarCollapseBtn) {
    sidebarCollapseBtn.addEventListener('click', () => setSidebarCollapsed(true));
}
if (sidebarExpandBtn) {
    sidebarExpandBtn.addEventListener('click', () => setSidebarCollapsed(false));
}
if (localStorage.getItem('sidebarCollapsed') === '1') {
    setSidebarCollapsed(true);
}

function showDashboard(element, skipHash = false) {
    pendingTool = null;
    if (window.event && window.event.preventDefault) window.event.preventDefault();
    if (!skipHash) {
        if (window.location.hash !== '#dashboard') history.pushState(null, null, '#dashboard');
    }

    // Update active state in sidebar
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if (element) element.classList.add('active');

    // Show dashboard, hide iframe
    showToolBar(null);
    const iframeViewEl = document.getElementById('iframe-view');
    document.getElementById('dashboard-view').style.display = 'block';
    renderHome();
    iframeViewEl.style.display = 'none';
    delete iframeViewEl.dataset.autoHeight;
    iframeViewEl.style.overflow = 'hidden';
    document.querySelector('.content-scroll').style.padding = '';

    // Keep a page that can be kept (QW-6), otherwise clear it to save memory
    parkActiveFrame();
    document.getElementById('tool-frame').style.height = '100%';
    
    // Close mobile sidebar if open
    if (sidebar) sidebar.classList.remove('open');
    if (sidebarOverlay) sidebarOverlay.classList.remove('active');
}

// ---------- home page ----------
// Greeting + today's numbers. The numbers are the ones My Task loaded last in
// this browser (task-hub.js saves them), so the home page asks the API nothing.
const HOME_CARDS = [['overdue', 'เลยกำหนด', 'bad'], ['dueToday', 'ครบวันนี้', 'wait'], ['followUpDue', 'ถึงวันติดตาม', ''], ['acknowledgementPending', 'รอรับทราบ', '']];
function renderHome() {
    const read = (k) => { try { return JSON.parse(localStorage.getItem('th_' + k)); } catch (e) { return null; } };
    const bkk = (o, d) => new Intl.DateTimeFormat('th-TH', Object.assign({ timeZone: 'Asia/Bangkok' }, o)).format(d);
    const now = new Date(), me = read('session') && read('me'), board = read('homeBoard');
    document.getElementById('helloName').textContent = me && me.nickname ? 'สวัสดี ' + me.nickname : 'หน้าแรก';
    document.getElementById('helloDate').textContent = bkk({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, now);
    const mine = !!(me && board && board.cards && board.who === me.memberId && (me.isAdmin === true || !Array.isArray(me.tools) || me.tools.indexOf('taskhub') !== -1));
    document.getElementById('todayBox').hidden = !mine;
    if (!mine) return;
    const strip = document.getElementById('todayStrip');
    strip.textContent = '';
    HOME_CARDS.forEach(([key, label, tone]) => {
        const n = Number(board.cards[key]) || 0;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = n ? tone : 'zero';
        b.dataset.open = 'taskhub';
        b.appendChild(document.createElement('b')).textContent = n;
        b.appendChild(document.createElement('span')).textContent = label;
        strip.appendChild(b);
    });
    const at = new Date(board.at), day = { day: 'numeric', month: 'short' };
    const time = bkk({ hour: '2-digit', minute: '2-digit' }, at);
    document.getElementById('todayAt').textContent = 'นับทุกงานที่คุณมองเห็นใน My Task · อัปเดต ' + (bkk(day, at) === bkk(day, now) ? '' : bkk(day, at) + ' ') + time;
}
// A card opens the same thing as its menu item (login check, new tab on phones).
document.getElementById('dashboard-view').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b) document.querySelector('.sidebar-tool-link[data-tool="' + b.dataset.open + '"]').click();
});
renderHome();
window.addEventListener('storage', renderHome);
window.addEventListener('focus', renderHome);

// The iframe that hosts each tool needs an explicit pixel height (it's the
// only reliable way to get a cross-origin iframe -- e.g. an Apps Script
// tool -- to scroll its own content correctly on mobile). A fixed
// "calc(100vh - 6rem)" only happened to match the desktop header's height;
// on mobile the header/sidebar chrome is a different size (and changes
// between portrait/landscape), so that guess left too little or a
// mismatched amount of room and made the iframe's internal scrolling feel
// broken or tiny. Measuring the element's actual on-screen position adapts
// to any header height, orientation, or device automatically.
// Nested cross-origin iframes on mobile can still be flaky for touch-scroll
// in some browsers/webviews even with a correct viewport, so these tools
// open as a real new tab on phones (matching how Dashboard/native pages
// already scroll perfectly) while staying embedded in-frame on desktop,
// where it feels like part of the same page as every other tool.
// ---------- Tool bar: refresh only the open tool ----------
// Tools with their own refresh button (and auto-update) don't get a second one.
const TOOLS_WITH_OWN_REFRESH = ['GEM Task Hub'];
let currentToolUrl = '';

function showToolBar(toolName, url) {
    const bar = document.getElementById('tool-bar');
    if (!bar) return;
    currentToolUrl = url || '';
    bar.style.display = toolName ? 'flex' : 'none';
    document.getElementById('tool-bar-name').textContent = toolName || '';
    bar.classList.toggle('own', TOOLS_WITH_OWN_REFRESH.indexOf(toolName) !== -1);
    document.getElementById('toolRefreshBtn').style.display = toolName && TOOLS_WITH_OWN_REFRESH.indexOf(toolName) === -1 ? '' : 'none';
    setToolRefreshBusy(false);
}

function setToolRefreshBusy(on) {
    const btn = document.getElementById('toolRefreshBtn');
    if (!btn) return;
    btn.disabled = on;
    btn.classList.toggle('is-busy', on);
    btn.querySelector('i').className = on ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-rotate-right';
    btn.querySelector('span').textContent = on ? 'กำลังโหลด...' : 'รีเฟรช';
}

function refreshCurrentTool() {
    const frame = document.getElementById('tool-frame');
    if (!frame || !currentToolUrl) return;
    setToolRefreshBusy(true);
    document.getElementById('iframe-loader').style.display = 'flex';
    const token = (refreshCurrentTool.token = (refreshCurrentTool.token || 0) + 1);
    const done = () => {
        if (token !== refreshCurrentTool.token) return;   // a newer refresh owns the button
        refreshCurrentTool.token++;
        setToolRefreshBusy(false); document.getElementById('iframe-loader').style.display = 'none';
    };
    setTimeout(done, 30000); // never leave the button stuck
    let sameOrigin = false;
    try { sameOrigin = !!frame.contentWindow.location.href; } catch (e) { sameOrigin = false; }
    if (sameOrigin) {
        frame.addEventListener('load', done, { once: true });
        frame.contentWindow.location.reload();          // keeps the tool's own URL state
    } else {
        frame.addEventListener('load', done, { once: true });
        frame.src = currentToolUrl;                      // cross-origin (Apps Script): setting src always reloads
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('toolRefreshBtn');
    if (btn) btn.addEventListener('click', refreshCurrentTool);
});

// ---------- Task Hub login for GAS tools (S-0) ----------
// The Capacity Board / PM Task Status Board run on Google's domain and
// cannot read the Task Hub login stored on this site. They ask this page
// for it with postMessage; we answer only a frame that sits inside the
// tool iframe we opened, or inside a tab we opened for it on mobile.
const SESSION_TOOL_URLS = [
    'https://script.google.com/macros/s/AKfycbw8Wf0ja9wenm4yasuH10hbfr5Jxjv-NjLxUjz1yaZvOxqTcGEq_YrXz5R30UlHvr3N/exec', // Capacity Board
    'https://script.google.com/macros/s/AKfycbzPkqKjpJWP8f4y7Uw5d0h-ClzrpGLKqk_JE-NeqTQvHDeBO0KwbIeiEU1fehjT_PQg/exec' // Meeting Agent
];
const sessionToolTabs = [];
function isSessionTool(url) {
    return SESSION_TOOL_URLS.some(u => String(url || '') === u || String(url || '').indexOf(u + '?') === 0);
}
window.addEventListener('message', (e) => {
    if (!e.data || e.data.cbSessionRequest !== true || !e.source) return;
    if (!/^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(e.origin)) return;
    const frame = document.getElementById('tool-frame');
    let trusted = false;
    try {
        // Apps Script nests the tool 1-2 frames deep inside Google's page.
        let w = e.source;
        for (let i = 0; i < 4 && w && !trusted; i++) {
            if (frame && w === frame.contentWindow && isSessionTool(frame.src)) trusted = true;
            const up = w.parent;
            if (up === w) break;
            w = up;
        }
        if (sessionToolTabs.some(t => t && !t.closed && e.source.top === t)) trusted = true;
    } catch (err) { trusted = false; }
    if (!trusted) return;
    let session = null;
    try { session = JSON.parse(localStorage.getItem('th_session')); } catch (err) { session = null; }
    e.source.postMessage({ cbSession: typeof session === 'string' ? session : '' }, e.origin);
});

// ---------- admin menu ----------
// "จัดการผู้ใช้" appears only when the Task Hub login (same site, so we can
// read it) is a system admin. This only hides the menu; the Task Hub API
// refuses admin actions for everyone else.
function syncAdminMenu() {
    renderHome();
    const group = document.getElementById('nav-admin-group');
    if (!group) return;
    let me = null;
    try { me = JSON.parse(localStorage.getItem('th_me')); } catch (err) { me = null; }
    let session = null;
    try { session = localStorage.getItem('th_session'); } catch (err) { session = null; }
    group.classList.toggle('menu-hidden', !(session && me && me.isAdmin === true));
    // A different login (or none): pages kept from the old one must go (QW-6).
    if (session !== syncAdminMenu.lastSession) {
        if (syncAdminMenu.lastSession !== undefined && typeof dropKeptFrames === 'function') dropKeptFrames();
        syncAdminMenu.lastSession = session;
    }
    // Per-page access (จัดการผู้ใช้ → สิทธิ์เข้าหน้า): hide tools this person
    // has no tick for. Not signed in, admin, or an old login without a tools
    // list = show everything (the tools themselves still check on the server).
    const limit = !!(session && me && me.isAdmin !== true && Array.isArray(me.tools));
    // data-tool-strict (Production Hub, pilot): shown only to a signed-in admin or someone ticked
    // for it — never to "not signed in" or an old login without a tools list.
    const allowedStrict = (id) => !!(session && me && (me.isAdmin === true || (Array.isArray(me.tools) && me.tools.indexOf(id) !== -1)));
    document.querySelectorAll('[data-tool]').forEach((node) => {
        const id = node.getAttribute('data-tool');
        const hide = node.hasAttribute('data-tool-strict') ? !allowedStrict(id) : (limit && me.tools.indexOf(id) === -1);
        node.classList.toggle('access-hidden', hide);
    });
}
syncAdminMenu();
window.addEventListener('storage', (e) => { if (e.key === 'th_me' || e.key === 'th_session' || e.key === null) syncAdminMenu(); });
window.addEventListener('focus', syncAdminMenu);

// Tools that only work with a Task Hub login. Task Hub itself is not listed:
// it has its own sign-in screen.
const LOGIN_TOOL_PAGES = ['user-admin.html', 'content-planner.html'];
let pendingTool = null;

function isHomeScreen() {
    return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function needsLogin(url) {
    return isSessionTool(url) || LOGIN_TOOL_PAGES.indexOf(String(url || '').split('?')[0]) !== -1;
}

function waitForToolLogin(element, toolName, url, skipHash) {
    if ((needsLogin(url) || (isHomeScreen() && url === 'task-hub.html')) && window.hubAuth && !window.hubAuth.signedIn()) {
        pendingTool = { element, toolName, url, skipHash };
        window.hubAuth.requireLogin('กรุณาเข้าสู่ระบบก่อนเปิด ' + toolName);
        return true;
    }
    pendingTool = null;
    return false;
}

function continueAfterLogin() {
    if (!pendingTool || !window.hubAuth || !window.hubAuth.signedIn()) return;
    const { element, toolName, url, skipHash } = pendingTool;
    pendingTool = null;
    // The credential callback is asynchronous. Keep it in the Hub rather
    // than trying to open a tab without an active tap gesture.
    loadToolInFrame(element, toolName, url, skipHash);
}
window.addEventListener('ninaHubSignedIn', continueAfterLogin);
window.addEventListener('storage', (e) => {
    if (e.key === 'th_session' && e.newValue) continueAfterLogin();
});

function openToolAdaptive(element, toolName, url) {
    if (waitForToolLogin(element, toolName, url, false)) return;
    if (isHomeScreen()) {
        loadToolInFrame(element, toolName, url);
        return;
    }
    if (window.innerWidth <= 768) {
        if (isSessionTool(url)) {
            // Keep a handle (no 'noopener') so the tool can ask for the login.
            const tab = window.open(url, '_blank');
            if (tab) sessionToolTabs.push(tab);
            return;
        }
        window.open(url, '_blank', 'noopener');
        return;
    }
    loadToolInFrame(element, toolName, url);
}

function sizeIframeView() {
    const iframeView = document.getElementById('iframe-view');
    if (!iframeView || iframeView.style.display === 'none') return;
    if (iframeView.dataset.autoHeight === 'true') return; // a tool is self-reporting its height instead
    const top = iframeView.getBoundingClientRect().top;
    const available = window.innerHeight - top;
    if (available > 100) iframeView.style.height = available + 'px';
}
window.addEventListener('resize', sizeIframeView);
window.addEventListener('orientationchange', () => setTimeout(sizeIframeView, 200));

// Nested iframes don't scroll reliably on mobile (iOS in particular can
// mis-map touch coordinates inside a fixed-height scrollable iframe, making
// scroll only register near one edge). Tools that opt in report their real
// content height via postMessage instead, so on mobile we grow the iframe
// to fit that height exactly and let the page's own natural scroll (already
// enabled at <=768px, see style.css) handle it -- no nested scroll region
// needed at all. Tools that don't send this message are unaffected.
window.addEventListener('message', (e) => {
    if (!e.data || e.data.ninaHubResize !== true) return;
    if (window.innerWidth > 768 || isHomeScreen()) return;
    const iframeView = document.getElementById('iframe-view');
    const toolFrame = document.getElementById('tool-frame');
    if (!iframeView || !toolFrame || iframeView.style.display === 'none') return;
    const height = Math.max(Number(e.data.height) || 0, 300);
    iframeView.dataset.autoHeight = 'true';
    iframeView.style.height = height + 'px';
    iframeView.style.overflow = 'visible';
    toolFrame.style.height = height + 'px';
});

// ---------- keep opened pages alive (QW-6) ----------
// Switching menus used to blank the tool frame, so coming back reloaded the
// page and all its data. Pages of this site that check for changes when
// shown again (event 'ninaHubShown') are now hidden instead, up to
// KEEP_ALIVE_MAX of them (least recently used goes first). They do not poll
// while hidden. Apps Script tools still reload each time for now.
// A different login (or sign-out) drops every kept page.
const THEMED_PAGES = ['task-hub.html', 'user-admin.html', 'content-planner.html'];
const KEEP_ALIVE_PAGES = ['task-hub.html', 'content-planner.html'];
let keptFrames = [];   // [{ url, el, used }]
let frameTemplate = null;

function keepAliveMax() { return window.innerWidth <= 768 ? 2 : 3; }
function canKeepAlive(url) {
    const page = String(url || '').split('#')[0].split('?')[0];
    return KEEP_ALIVE_PAGES.indexOf(page) !== -1;
}
function newToolFrame() {
    const f = document.createElement('iframe');
    f.id = 'tool-frame';
    f.setAttribute('style', frameTemplate.style);
    f.setAttribute('onload', frameTemplate.onload);
    return f;
}
// The open page leaves the screen: hide and keep it, or blank it as before.
function parkActiveFrame() {
    const f = document.getElementById('tool-frame');
    if (!f) return;
    if (!frameTemplate) frameTemplate = { style: f.getAttribute('style') || '', onload: f.getAttribute('onload') || '' };
    const url = f.dataset.url || '';
    if (!f.getAttribute('src') || !canKeepAlive(url)) { f.src = ''; delete f.dataset.url; return; }
    f.removeAttribute('id');
    f.style.display = 'none';
    keptFrames = keptFrames.filter(k => k.url !== url);
    keptFrames.push({ url, el: f, used: Date.now() });
    while (keptFrames.length > keepAliveMax()) keptFrames.shift().el.remove();
    f.parentNode.insertBefore(newToolFrame(), f);
}
function showKeptFrame(url) {
    const i = keptFrames.findIndex(k => k.url === url);
    if (i === -1) return false;
    const kept = keptFrames.splice(i, 1)[0].el;
    const blank = document.getElementById('tool-frame');
    if (blank && blank !== kept) blank.remove();
    kept.id = 'tool-frame';
    kept.style.display = '';
    kept.style.height = '100%';
    try { kept.contentWindow.dispatchEvent(new kept.contentWindow.Event('ninaHubShown')); } catch (e) { /* page went away */ }
    return true;
}
function dropKeptFrames() {
    keptFrames.forEach(k => k.el.remove());
    keptFrames = [];
}

function loadToolInFrame(element, toolName, url, skipHash = false) {
    if (window.event && window.event.preventDefault) window.event.preventDefault();
    let targetHash = window.location.hash;
    if (!skipHash) {
        const hashId = '#' + toolName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        if (window.location.hash !== hashId) history.pushState(null, null, hashId);
        targetHash = hashId;
    }

    // Update active state in sidebar
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    if (element) element.classList.add('active');

    // Show iframe, hide dashboard
    document.getElementById('dashboard-view').style.display = 'none';
    showToolBar(toolName, url);
    const iframeView = document.getElementById('iframe-view');
    iframeView.style.display = 'block';

    // Reset any auto-height left over from a previous tool that
    // self-reports its size, so a tool that doesn't opt in falls back to
    // the normal fixed-height behavior instead of inheriting a stale size.
    delete iframeView.dataset.autoHeight;
    iframeView.style.overflow = 'hidden';
    document.getElementById('tool-frame').style.height = '100%';

    // Remove padding for iframe view to prevent cropping
    if (window.innerWidth <= 768) {
        document.querySelector('.content-scroll').style.padding = '0';
    } else {
        document.querySelector('.content-scroll').style.padding = '0 1rem';
    }

    // Back to a page opened earlier: show it as it was (QW-6). Otherwise load it.
    parkActiveFrame();
    if (showKeptFrame(url)) {
        document.getElementById('iframe-loader').style.display = 'none';
    } else {
        const frame = document.getElementById('tool-frame');
        document.getElementById('iframe-loader').style.display = 'flex';
        frame.dataset.url = url;
        // Pages that follow light / dark (theme.js); the others still expect a white page behind them.
        frame.classList.toggle('themed', THEMED_PAGES.indexOf(url.split('?')[0]) !== -1);
        frame.src = url;
    }
    sizeIframeView();

    // Close mobile sidebar if open
    sidebar.classList.remove('open');
    sidebarOverlay.classList.remove('active');
}

function openTool(action, details, url) {
    const newTab = window.open('about:blank', '_blank');
    if (newTab) {
        newTab.document.write('<div style="display:flex;justify-content:center;align-items:center;height:100vh;font-family:sans-serif;font-size:20px;color:#666;">กำลังโหลด...</div>');
    }

    // Call API to log
    fetch(API_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: action, details: details })
    }).then(() => {
        if (newTab) newTab.location.href = url;
        else window.location.href = url;
    }).catch((err) => {
        if (newTab) newTab.location.href = url;
        else window.location.href = url;
    });
}

function openManual(driveIdOrUrl, title) {
    pdfTitle.textContent = title;
    pdfModal.classList.add('active');
    
    pdfIframe.style.display = 'block';
    pdfLoader.style.display = 'flex';
    pdfIframe.style.opacity = '0';
    
    const targetUrl = driveIdOrUrl.startsWith('http') ? driveIdOrUrl : 'https://drive.google.com/file/d/' + driveIdOrUrl + '/preview';
    pdfIframe.src = targetUrl;

    pdfIframe.onload = function() {
        pdfLoader.style.display = 'none';
        pdfIframe.style.transition = 'opacity 0.5s ease';
        pdfIframe.style.opacity = '1';
    };
}

function closePdfModal() {
    pdfModal.classList.remove('active');
    setTimeout(() => {
        pdfIframe.src = '';
    }, 300);
}

pdfModal.addEventListener('click', function(e) {
    if (e.target === pdfModal) {
        closePdfModal();
    }
});

document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && pdfModal.classList.contains('active')) {
        closePdfModal();
    }
});

// Router Logic
function handleRouting() {
    const hash = window.location.hash;
    if (!hash || hash === '' || hash === '#' || hash === '#dashboard') {
        showDashboard(document.getElementById('nav-dashboard'), true);
        return;
    }

    // Iterate sidebar links to find match
    const links = document.querySelectorAll('.sidebar-tool-link');
    for (let i = 0; i < links.length; i++) {
        const link = links[i];
        const onclickAttr = link.getAttribute('onclick');
        if (onclickAttr) {
            // Both menu styles: loadToolInFrame(...) and openToolAdaptive(...) — a browser
            // refresh must come back to the tool, not fall through to the Dashboard.
            const match = onclickAttr.match(/(?:loadToolInFrame|openToolAdaptive)\(this,\s*'([^']+)',\s*'([^']+)'\)/);
            if (match) {
                const toolName = match[1];
                const url = match[2];
                const expectedHash = '#' + toolName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                if (hash === expectedHash || (hash === '#creative-team' && toolName === 'GEM Review Queue') || (hash === '#creative_team' && toolName === 'GEM Review Queue')) {
                    if (!waitForToolLogin(link, toolName, url, true)) loadToolInFrame(link, toolName, url, true);
                    return;
                }
            }
        }
    }
    // Default to dashboard if hash not found
    showDashboard(document.getElementById('nav-dashboard'), true);
}

window.addEventListener('DOMContentLoaded', handleRouting);
window.addEventListener('hashchange', handleRouting);
window.addEventListener('ninaHubSessionExpired', () => {
    if (location.hash && location.hash !== '#dashboard') handleRouting();
});
