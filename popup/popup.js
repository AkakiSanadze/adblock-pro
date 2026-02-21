// ============================================
// AdBlock Pro - Popup Script
// ============================================

(function () {
  'use strict';

  // DOM Elements
  const elements = {
    mainToggle: document.getElementById('main-toggle'),
    statusBanner: document.getElementById('status-banner'),
    statusTitle: document.getElementById('status-title'),
    statAds: document.getElementById('stat-ads'),
    statTrackers: document.getElementById('stat-trackers'),
    statTotal: document.getElementById('stat-total'),
    siteDomain: document.getElementById('site-domain'),
    siteBlocked: document.getElementById('site-blocked'),
    siteToggle: document.getElementById('site-toggle'),
    siteToggleText: document.getElementById('site-toggle-text'),
    btnPause: document.getElementById('btn-pause'),
    btnReport: document.getElementById('btn-report'),
    btnSettings: document.getElementById('btn-settings')
  };

  // State
  let currentTab = null;
  let settings = {};
  let isWhitelisted = false;
  let pauseTimeout = null;
  let pausedUntil = null;

  // ============================================
  // API Helpers
  // ============================================

  async function sendMessage(action, data = {}) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action, ...data }, resolve);
    });
  }

  async function getCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  function extractDomain(url) {
    try {
      const hostname = new URL(url).hostname;
      return hostname.replace('www.', '');
    } catch {
      return 'Unknown';
    }
  }

  // ============================================
  // Data Loading
  // ============================================

  async function loadStats() {
    const stats = await sendMessage('getStats');

    elements.statAds.textContent = formatNumber(stats.adsBlocked || 0);
    elements.statTrackers.textContent = formatNumber(stats.trackersBlocked || 0);
    elements.statTotal.textContent = formatNumber(stats.totalBlocked || 0);
  }

  async function loadSettings() {
    settings = await sendMessage('getSettings') || { enabled: true };

    if (settings.pausedUntil && settings.pausedUntil > Date.now()) {
      pausedUntil = settings.pausedUntil;
      updatePausedUI();
      startPauseCountdown();
    } else if (settings.pausedUntil) {
      settings.enabled = true;
      settings.pausedUntil = null;
      await chrome.storage.local.set({ settings });
    }

    updateToggleUI(settings.enabled && !pausedUntil);
  }

  async function loadTabStats() {
    if (!currentTab) return;

    const tabStats = await sendMessage('getTabStats', { tabId: currentTab.id });
    elements.siteBlocked.textContent = tabStats.blocked || 0;
  }

  async function checkWhitelist() {
    if (!currentTab || !currentTab.url) return;

    const result = await sendMessage('checkWhitelist', { url: currentTab.url });
    isWhitelisted = result.isWhitelisted;
    updateWhitelistUI();
  }

  // ============================================
  // UI Updates
  // ============================================

  function updateToggleUI(enabled) {
    elements.mainToggle.checked = enabled;

    if (pausedUntil) {
      elements.statusBanner.classList.add('paused');
      elements.statusBanner.classList.remove('inactive');
      elements.statusTitle.textContent = 'Paused';
    } else if (enabled) {
      elements.statusBanner.classList.remove('inactive', 'paused');
      elements.statusTitle.textContent = 'Protection Active';
    } else {
      elements.statusBanner.classList.add('inactive');
      elements.statusBanner.classList.remove('paused');
      elements.statusTitle.textContent = 'Protection Disabled';
    }
  }

  function updatePausedUI() {
    elements.mainToggle.checked = false;
    elements.statusBanner.classList.add('paused');
    elements.statusBanner.classList.remove('inactive');

    if (pausedUntil) {
      const remaining = Math.ceil((pausedUntil - Date.now()) / 1000 / 60);
      elements.statusTitle.textContent = `Paused (${remaining}m remaining)`;
    } else {
      elements.statusTitle.textContent = 'Paused (until restart)';
    }
  }

  function updateWhitelistUI() {
    if (isWhitelisted) {
      elements.siteToggle.classList.add('whitelisted');
      elements.siteToggleText.textContent = 'Remove from whitelist';
    } else {
      elements.siteToggle.classList.remove('whitelisted');
      elements.siteToggleText.textContent = 'Whitelist this site';
    }
  }

  function formatNumber(num) {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + 'K';
    }
    return num.toString();
  }

  function startPauseCountdown() {
    if (pauseTimeout) clearInterval(pauseTimeout);

    pauseTimeout = setInterval(async () => {
      if (!pausedUntil) {
        return;
      }
      if (pausedUntil <= Date.now()) {
        clearInterval(pauseTimeout);
        pausedUntil = null;
        settings.enabled = true;
        settings.pausedUntil = null;
        await chrome.storage.local.set({ settings });
        updateToggleUI(true);
      } else {
        updatePausedUI();
      }
    }, 1000);
  }

  // Cleanup on popup unload
  window.addEventListener('unload', () => {
    if (pauseTimeout) {
      clearInterval(pauseTimeout);
      pauseTimeout = null;
    }
  });

  // ============================================
  // Pause/Unpause Functions
  // ============================================

  async function pauseProtection(duration) {
    const until = duration ? Date.now() + duration : null;
    await chrome.runtime.sendMessage({ action: 'pause', until });

    pausedUntil = until;
    settings.enabled = false;
    settings.pausedUntil = until;
    await chrome.storage.local.set({ settings });

    updatePausedUI();
    if (until) {
      startPauseCountdown();
    }
  }

  async function unpauseProtection() {
    await chrome.runtime.sendMessage({ action: 'unpause' });

    if (pauseTimeout) {
      clearInterval(pauseTimeout);
      pauseTimeout = null;
    }
    pausedUntil = null;
    settings.enabled = true;
    settings.pausedUntil = null;
    await chrome.storage.local.set({ settings });

    updateToggleUI(true);
  }

  // ============================================
  // Event Handlers
  // ============================================

  async function handleToggle() {
    if (pausedUntil) {
      await unpauseProtection();
      return;
    }

    settings = await sendMessage('toggleEnabled');
    updateToggleUI(settings.enabled);
  }

  async function handleWhitelist() {
    const domain = extractDomain(currentTab.url);

    if (isWhitelisted) {
      await sendMessage('removeFromWhitelist', { domain });
    } else {
      await sendMessage('addToWhitelist', { domain });
    }

    await checkWhitelist();
  }

  async function handlePause() {
    const durations = [
      { label: '30 seconds', ms: 30000 },
      { label: '5 minutes', ms: 300000 },
      { label: '15 minutes', ms: 900000 },
      { label: '1 hour', ms: 3600000 },
      { label: 'Until restarted', ms: null }
    ];

    const menu = document.createElement('div');
    menu.className = 'pause-menu';
    menu.innerHTML = `
      <div class="pause-menu-content">
        <div class="pause-menu-title">Pause Protection</div>
        ${durations.map(d => `
          <button class="pause-option" data-ms="${d.ms}" data-indefinite="${d.ms === null}">${d.label}</button>
        `).join('')}
        <button class="pause-cancel">Cancel</button>
      </div>
    `;

    menu.querySelectorAll('.pause-option').forEach(btn => {
      btn.addEventListener('click', async () => {
        const isIndefinite = btn.dataset.indefinite === 'true';
        const ms = isIndefinite ? null : parseInt(btn.dataset.ms);
        await pauseProtection(ms);
        menu.remove();
      });
    });

    const cancelBtn = menu.querySelector('.pause-cancel');
    cancelBtn.addEventListener('click', () => menu.remove());

    document.body.appendChild(menu);
  }

  function handleReport() {
    chrome.tabs.create({ url: 'https://github.com/akakisanadze/adblock-pro/issues' });
  }

  function handleSettings() {
    chrome.runtime.openOptionsPage();
  }

  // ============================================
  // Initialize
  // ============================================

  async function init() {
    currentTab = await getCurrentTab();

    if (currentTab && currentTab.url) {
      elements.siteDomain.textContent = extractDomain(currentTab.url);
    } else {
      elements.siteDomain.textContent = 'N/A (Chrome page)';
    }

    await Promise.all([
      loadSettings(),
      loadStats(),
      loadTabStats(),
      checkWhitelist()
    ]);

    elements.mainToggle.addEventListener('change', handleToggle);
    elements.siteToggle.addEventListener('click', handleWhitelist);
    elements.btnPause.addEventListener('click', handlePause);
    elements.btnReport.addEventListener('click', handleReport);
    elements.btnSettings.addEventListener('click', handleSettings);
  }

  init();
})();
