// ============================================
// AdBlock Pro - Options Page Script
// ============================================

(function () {
  'use strict';

  // DOM Elements
  const elements = {
    // Settings
    settingEnabled: document.getElementById('setting-enabled'),
    settingBadge: document.getElementById('setting-badge'),

    // Filter toggles
    filterAds: document.getElementById('filter-ads'),
    filterTrackers: document.getElementById('filter-trackers'),
    filterAnnoyances: document.getElementById('filter-annoyances'),
    filterMalware: document.getElementById('filter-malware'),
    filterCosmetic: document.getElementById('filter-cosmetic'),
    filterYoutube: document.getElementById('filter-youtube'),

    // Whitelist
    whitelistInput: document.getElementById('whitelist-input'),
    whitelistAdd: document.getElementById('whitelist-add'),
    whitelistList: document.getElementById('whitelist-list'),

    // Stats
    statTotal: document.getElementById('stat-total'),
    statAds: document.getElementById('stat-ads'),
    statTrackers: document.getElementById('stat-trackers'),
    statTime: document.getElementById('stat-time'),
    resetStats: document.getElementById('reset-stats'),

    // Export/Import
    exportSettings: document.getElementById('export-settings'),
    importSettings: document.getElementById('import-settings'),
    importFile: document.getElementById('import-file'),

    // About
    ruleCount: document.getElementById('rule-count'),
    lastUpdated: document.getElementById('last-updated'),

    // Footer links
    linkPrivacy: document.getElementById('link-privacy'),
    linkSupport: document.getElementById('link-support')
  };

  // Default settings
  const DEFAULT_SETTINGS = {
    enabled: true,
    showBadge: true,
    filters: {
      ads: true,
      trackers: true,
      annoyances: true,
      malware: true,
      cosmetic: true,
      youtube: true
    }
  };

  // State
  let settings = {};
  let whitelist = [];

  // ============================================
  // API Helpers
  // ============================================

  async function sendMessage(action, data = {}) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action, ...data }, resolve);
    });
  }

  // ============================================
  // Data Loading
  // ============================================

  async function loadSettings() {
    const data = await chrome.storage.local.get('settings');
    settings = data.settings || DEFAULT_SETTINGS;

    // General settings
    elements.settingEnabled.checked = settings.enabled;
    elements.settingBadge.checked = settings.showBadge;

    // Filter settings
    if (settings.filters) {
      elements.filterAds.checked = settings.filters.ads;
      elements.filterTrackers.checked = settings.filters.trackers;
      elements.filterAnnoyances.checked = settings.filters.annoyances;
      elements.filterMalware.checked = settings.filters.malware;
      elements.filterCosmetic.checked = settings.filters.cosmetic;
      elements.filterYoutube.checked = settings.filters.youtube;
    }
  }

  async function loadWhitelist() {
    whitelist = await sendMessage('getWhitelist') || [];
    renderWhitelist();
  }

  async function loadStats() {
    const stats = await sendMessage('getStats') || {
      totalBlocked: 0,
      adsBlocked: 0,
      trackersBlocked: 0
    };

    elements.statTotal.textContent = formatNumber(stats.totalBlocked || 0);
    elements.statAds.textContent = formatNumber(stats.adsBlocked || 0);
    elements.statTrackers.textContent = formatNumber(stats.trackersBlocked || 0);

    const timeSaved = Math.floor((stats.totalBlocked || 0) * 0.5);
    elements.statTime.textContent = formatTime(timeSaved);
  }

  async function loadRuleCount() {
    try {
      const rulesets = await chrome.declarativeNetRequest.getEnabledRulesets();
      let totalCount = 0;

      for (const rulesetId of rulesets) {
        const rules = await chrome.declarativeNetRequest.getStaticRules({ rulesetId });
        totalCount += rules.length;
      }

      elements.ruleCount.textContent = formatNumber(totalCount);
    } catch (e) {
      // Manual count from JSON files
      let count = 0;
      const ruleFiles = ['main-ads', 'trackers', 'annoyances', 'malware'];

      for (const file of ruleFiles) {
        try {
          const response = await fetch(chrome.runtime.getURL(`rules/static/${file}.json`));
          const rules = await response.json();
          count += rules.length;
        } catch (e) { }
      }

      elements.ruleCount.textContent = formatNumber(count);
    }
  }

  // ============================================
  // Settings
  // ============================================

  async function saveSettings() {
    settings = {
      enabled: elements.settingEnabled.checked,
      showBadge: elements.settingBadge.checked,
      filters: {
        ads: elements.filterAds.checked,
        trackers: elements.filterTrackers.checked,
        annoyances: elements.filterAnnoyances.checked,
        malware: elements.filterMalware.checked,
        cosmetic: elements.filterCosmetic.checked,
        youtube: elements.filterYoutube.checked
      }
    };

    await chrome.storage.local.set({ settings });

    // Update enabled rulesets based on filter settings
    await updateRulesets();

    // Show save indicator
    showNotification('Settings saved');
  }

  async function updateRulesets() {
    const rulesetsToEnable = [];
    const rulesetsToDisable = [];

    if (settings.filters.ads) rulesetsToEnable.push('main-ads');
    else rulesetsToDisable.push('main-ads');

    if (settings.filters.trackers) rulesetsToEnable.push('trackers');
    else rulesetsToDisable.push('trackers');

    if (settings.filters.annoyances) rulesetsToEnable.push('annoyances');
    else rulesetsToDisable.push('annoyances');

    if (settings.filters.malware) rulesetsToEnable.push('malware');
    else rulesetsToDisable.push('malware');

    try {
      if (rulesetsToEnable.length > 0) {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          enableRulesetIds: rulesetsToEnable
        });
      }
      if (rulesetsToDisable.length > 0) {
        await chrome.declarativeNetRequest.updateEnabledRulesets({
          disableRulesetIds: rulesetsToDisable
        });
      }
    } catch (e) {
      console.error('Failed to update rulesets:', e);
      showNotification('Failed to update blocking rules', 'error');
    }
  }

  // ============================================
  // Whitelist
  // ============================================

  function renderWhitelist() {
    if (whitelist.length === 0) {
      elements.whitelistList.innerHTML = '<div class="empty-state">No websites in whitelist</div>';
      return;
    }

    elements.whitelistList.innerHTML = whitelist.map(domain => `
      <div class="whitelist-item">
        <span>${domain}</span>
        <button data-domain="${domain}" class="btn-remove">Remove</button>
      </div>
    `).join('');

    elements.whitelistList.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => removeFromWhitelist(btn.dataset.domain));
    });
  }

  async function addToWhitelist() {
    const domain = elements.whitelistInput.value.trim().toLowerCase();
    if (!domain) return;

    let cleanDomain = domain;
    try {
      if (domain.includes('://')) {
        cleanDomain = new URL(domain).hostname;
      }
      cleanDomain = cleanDomain.replace('www.', '');
    } catch (e) { }

    if (!cleanDomain || whitelist.includes(cleanDomain)) return;

    await sendMessage('addToWhitelist', { domain: cleanDomain });
    whitelist.push(cleanDomain);
    elements.whitelistInput.value = '';
    renderWhitelist();
    showNotification(`${cleanDomain} added to whitelist`);
  }

  async function removeFromWhitelist(domain) {
    await sendMessage('removeFromWhitelist', { domain });
    whitelist = whitelist.filter(d => d !== domain);
    renderWhitelist();
    showNotification(`${domain} removed from whitelist`);
  }

  // ============================================
  // Export/Import
  // ============================================

  async function exportSettings() {
    const data = {
      settings: settings,
      whitelist: whitelist,
      exportDate: new Date().toISOString(),
      version: '1.0.0'
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `adblock-pro-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();

    URL.revokeObjectURL(url);
    showNotification('Settings exported');
  }

  async function importSettings() {
    elements.importFile.click();
  }

  async function handleImport(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error('Invalid JSON format');
      }

      if (!data.settings && !data.whitelist) {
        throw new Error('Invalid settings file');
      }

      if (data.settings) {
        settings = { ...DEFAULT_SETTINGS, ...data.settings };
        await chrome.storage.local.set({ settings });
        await loadSettings();
        await updateRulesets(); // Ensure rules are synced
      }

      if (data.whitelist && Array.isArray(data.whitelist)) {
        await chrome.storage.local.set({ whitelist: data.whitelist });
        whitelist = data.whitelist;
        renderWhitelist();
        // Trigger whitelist update in background
        await sendMessage('reloadWhitelist');
      }

      showNotification('Settings imported successfully');
    } catch (e) {
      console.error(e);
      showNotification('Failed to import settings: ' + e.message, 'error');
    }

    event.target.value = '';
  }

  // ============================================
  // Statistics
  // ============================================

  async function resetStatistics() {
    if (!confirm('Are you sure you want to reset all statistics?')) return;

    await sendMessage('resetStats');
    await loadStats();
    showNotification('Statistics reset');
  }

  // ============================================
  // Helpers
  // ============================================

  function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  }

  function formatTime(seconds) {
    if (seconds >= 3600) return Math.floor(seconds / 3600) + 'h';
    if (seconds >= 60) return Math.floor(seconds / 60) + 'm';
    return seconds + 's';
  }

  function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      padding: 12px 20px;
      background: ${type === 'error' ? '#EF4444' : '#10B981'};
      color: white;
      border-radius: 8px;
      font-size: 14px;
      z-index: 1000;
      animation: slideIn 0.3s ease;
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
      notification.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => notification.remove(), 300);
    }, 2000);
  }

  // ============================================
  // Event Listeners
  // ============================================

  function setupEventListeners() {
    // General settings
    elements.settingEnabled.addEventListener('change', saveSettings);
    elements.settingBadge.addEventListener('change', saveSettings);

    // Filter toggles
    elements.filterAds.addEventListener('change', saveSettings);
    elements.filterTrackers.addEventListener('change', saveSettings);
    elements.filterAnnoyances.addEventListener('change', saveSettings);
    elements.filterMalware.addEventListener('change', saveSettings);
    elements.filterCosmetic.addEventListener('change', saveSettings);
    elements.filterYoutube.addEventListener('change', saveSettings);

    // Whitelist
    elements.whitelistAdd.addEventListener('click', addToWhitelist);
    elements.whitelistInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') addToWhitelist();
    });

    // Stats
    elements.resetStats.addEventListener('click', resetStatistics);

    // Export/Import
    elements.exportSettings.addEventListener('click', exportSettings);
    elements.importSettings.addEventListener('click', importSettings);
    elements.importFile.addEventListener('change', handleImport);

    // Footer links
    if (elements.linkPrivacy) {
      elements.linkPrivacy.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://github.com/adblock-pro/privacy' });
      });
    }

    if (elements.linkSupport) {
      elements.linkSupport.addEventListener('click', (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: 'https://github.com/adblock-pro/support' });
      });
    }
  }

  // ============================================
  // Initialize
  // ============================================

  async function init() {
    await Promise.all([
      loadSettings(),
      loadWhitelist(),
      loadStats()
    ]);

    loadRuleCount();

    // Set last updated
    elements.lastUpdated.textContent = new Date().toLocaleDateString();

    setupEventListeners();
  }

  // Add animation styles
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
      from { transform: translateX(0); opacity: 1; }
      to { transform: translateX(100%); opacity: 0; }
    }
  `;
  document.head.appendChild(style);

  // Start
  init();
})();
