// ============================================
// AdBlock Pro - Service Worker (Background)
// Production Mode - High-Performance DNR
// ============================================

const STORAGE_KEYS = {
  STATS: 'statistics',
  WHITELIST: 'whitelist',
  SETTINGS: 'settings'
};

const DEFAULT_STATS = {
  totalBlocked: 0,
  adsBlocked: 0,
  trackersBlocked: 0,
  annoyancesBlocked: 0,
  malwareBlocked: 0,
  installDate: Date.now()
};

const DEFAULT_SETTINGS = {
  enabled: true,
  showBadge: true,
  pausedUntil: null,
  filters: {
    ads: true,
    trackers: true,
    annoyances: true,
    malware: true,
    cosmetic: true,
    youtube: true
  }
};

const RULESET_IDS = ['main-ads', 'trackers', 'annoyances', 'malware'];
const DYNAMIC_RULE_ID_START = 10000;

// ============================================
// Event Listeners
// ============================================

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    await chrome.storage.local.set({
      [STORAGE_KEYS.STATS]: DEFAULT_STATS,
      [STORAGE_KEYS.WHITELIST]: [],
      [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS
    });
  }

  await initializeState();
});

chrome.runtime.onStartup.addListener(async () => {
  await initializeState();
});

async function initializeState() {
  const settings = await getSettings();

  // Check if pause expired while extension was inactive
  if (settings.pausedUntil && settings.pausedUntil <= Date.now()) {
    settings.enabled = true;
    settings.pausedUntil = null;
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
  } else if (settings.pausedUntil) {
    schedulePauseExpiryAlarm(settings.pausedUntil);
  }

  await syncRulesets(settings);
  await updateWhitelistRules();
  setupContextMenus();
}

function setupContextMenus() {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'whitelist-site',
        title: 'Whitelist This Site',
        contexts: ['page', 'frame']
      });

      chrome.contextMenus.create({
        id: 'toggle-protection-menu',
        title: 'Toggle Protection',
        contexts: ['page', 'frame']
      });
    });
  } catch (e) {
    console.error('[AdBlock Pro] Error creating context menus:', e);
  }
}

// Alarm listener for pause expiration
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'checkPauseExpiry') {
    await checkPauseExpiry();
  }
});

function schedulePauseExpiryAlarm(pausedUntil) {
  chrome.alarms.clear('checkPauseExpiry', () => {
    if (pausedUntil && pausedUntil > Date.now()) {
      chrome.alarms.create('checkPauseExpiry', { when: pausedUntil });
    }
  });
}

async function checkPauseExpiry() {
  const settings = await getSettings();
  if (settings.pausedUntil && settings.pausedUntil <= Date.now()) {
    settings.enabled = true;
    settings.pausedUntil = null;
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
    await syncRulesets(settings);
    await notifyStateChange();
  }
}

// Keyboard shortcuts
chrome.commands.onCommand.addListener(async (command) => {
  switch (command) {
    case 'toggle-protection':
      await toggleProtection();
      break;
    case 'whitelist-current-site':
      await whitelistCurrentSite();
      break;
  }
});

// Context menu clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  switch (info.menuItemId) {
    case 'whitelist-site':
      await whitelistCurrentSite();
      break;
    case 'toggle-protection-menu':
      await toggleProtection();
      break;
  }
});

// DNR rule matched debug listener (guarded for cross-browser compatibility)
if (chrome.declarativeNetRequest?.onRuleMatchedDebug?.addListener) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
    const settings = await getSettings();
    if (!settings.enabled || (settings.pausedUntil && settings.pausedUntil > Date.now())) {
      return;
    }

  const tabId = info.request.tabId;
  const rulesetId = info.rule.rulesetId;

  // Increment aggregate and specific category stats
  if (rulesetId === 'trackers') {
    await incrementStats('trackersBlocked');
  } else if (rulesetId === 'annoyances') {
    await incrementStats('annoyancesBlocked');
  } else if (rulesetId === 'malware') {
    await incrementStats('malwareBlocked');
  } else {
    await incrementStats('adsBlocked');
  }

    if (tabId && tabId !== -1) {
      await updateTabStats(tabId, info);
      await updateBadge(tabId);
    }
  });
}

// Tab navigation events
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading' && tab.url) {
    await resetTabStats(tabId);
  }

  if (changeInfo.status === 'complete' && tab.url) {
    await updateBadge(tabId, tab.url);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  try {
    await chrome.storage.session.remove(`tab_${tabId}`);
  } catch (_) {}
});

// ============================================
// Core State & Settings Functions
// ============================================

async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
}

async function getExtensionStatus() {
  const settings = await getSettings();
  const now = Date.now();
  const paused = Boolean(settings.pausedUntil && settings.pausedUntil > now);
  return {
    enabled: settings.enabled !== false,
    paused,
    pausedUntil: settings.pausedUntil,
    active: settings.enabled !== false && !paused
  };
}

async function notifyStateChange() {
  const allTabs = await chrome.tabs.query({});
  allTabs.forEach((tab) => {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, { action: 'protectionToggled' }).catch(() => {});
      updateBadge(tab.id, tab.url);
    }
  });
}

async function getStats() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.STATS);
  return data[STORAGE_KEYS.STATS] || DEFAULT_STATS;
}

async function incrementStats(type) {
  const stats = await getStats();
  stats[type] = (stats[type] || 0) + 1;
  stats.totalBlocked = (stats.totalBlocked || 0) + 1;
  await chrome.storage.local.set({ [STORAGE_KEYS.STATS]: stats });
}

async function getTabStats(tabId) {
  try {
    const data = await chrome.storage.session.get(`tab_${tabId}`);
    return data[`tab_${tabId}`] || { blocked: 0, items: [] };
  } catch (_) {
    return { blocked: 0, items: [] };
  }
}

async function updateTabStats(tabId, info) {
  try {
    const tabStats = await getTabStats(tabId);
    tabStats.blocked++;
    tabStats.items.push({
      url: info.request.url,
      type: info.request.type,
      ruleId: info.rule.ruleId,
      rulesetId: info.rule.rulesetId,
      timestamp: Date.now()
    });

    if (tabStats.items.length > 50) {
      tabStats.items = tabStats.items.slice(-50);
    }

    await chrome.storage.session.set({ [`tab_${tabId}`]: tabStats });
  } catch (_) {}
}

async function resetTabStats(tabId) {
  try {
    await chrome.storage.session.set({
      [`tab_${tabId}`]: { blocked: 0, items: [] }
    });
  } catch (_) {}
}

async function updateBadge(tabId, url) {
  if (!tabId || tabId === -1) return;

  const status = await getExtensionStatus();

  // If paused
  if (status.paused) {
    await chrome.action.setBadgeText({ tabId, text: '⏸' });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#F59E0B' });
    return;
  }

  // If globally disabled
  if (!status.enabled) {
    await chrome.action.setBadgeText({ tabId, text: 'OFF' });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#6B7280' });
    return;
  }

  // If site is whitelisted
  if (url) {
    const isWhitelisted = await checkWhitelist(url);
    if (isWhitelisted) {
      await chrome.action.setBadgeText({ tabId, text: '✓' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#10B981' });
      return;
    }
  }

  const settings = await getSettings();
  if (!settings.showBadge) {
    await chrome.action.setBadgeText({ tabId, text: '' });
    return;
  }

  const tabStats = await getTabStats(tabId);
  const count = tabStats.blocked;

  await chrome.action.setBadgeText({
    tabId,
    text: count > 0 ? (count > 999 ? '999+' : count.toString()) : ''
  });

  await chrome.action.setBadgeBackgroundColor({
    tabId,
    color: '#4F46E5'
  });
}

// ============================================
// DNR Ruleset Management & Synchronization
// ============================================

async function syncRulesets(providedSettings) {
  try {
    const settings = providedSettings || (await getSettings());
    const isPaused = settings.pausedUntil && settings.pausedUntil > Date.now();
    const isGloballyActive = settings.enabled !== false && !isPaused;

    if (!isGloballyActive) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        disableRulesetIds: RULESET_IDS
      });
      return;
    }

    const filters = settings.filters || DEFAULT_SETTINGS.filters;
    const enableRulesetIds = [];
    const disableRulesetIds = [];

    // Map filters to static DNR rulesets
    if (filters.ads !== false) enableRulesetIds.push('main-ads');
    else disableRulesetIds.push('main-ads');

    if (filters.trackers !== false) enableRulesetIds.push('trackers');
    else disableRulesetIds.push('trackers');

    if (filters.annoyances !== false) enableRulesetIds.push('annoyances');
    else disableRulesetIds.push('annoyances');

    if (filters.malware !== false) enableRulesetIds.push('malware');
    else disableRulesetIds.push('malware');

    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds,
      disableRulesetIds
    });
  } catch (error) {
    console.error('[AdBlock Pro] Error syncing rulesets:', error);
  }
}

async function updateWhitelistRules() {
  const whitelist = await getWhitelist();

  try {
    const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
    const existingIds = existingRules.map((r) => r.id);

    if (existingIds.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existingIds
      });
    }

    if (whitelist.length > 0) {
      const rules = [];
      whitelist.forEach((domain, index) => {
        // 1. Allow all sub-requests initiated within the whitelisted site
        rules.push({
          id: DYNAMIC_RULE_ID_START + index * 2,
          priority: 200,
          action: { type: 'allowAllRequests' },
          condition: {
            urlFilter: `||${domain}^`,
            resourceTypes: ['main_frame', 'sub_frame']
          }
        });
        // 2. Allow direct requests to the domain
        rules.push({
          id: DYNAMIC_RULE_ID_START + index * 2 + 1,
          priority: 200,
          action: { type: 'allow' },
          condition: {
            urlFilter: `||${domain}^`,
            resourceTypes: [
              'main_frame',
              'sub_frame',
              'stylesheet',
              'script',
              'image',
              'font',
              'object',
              'xmlhttprequest',
              'ping',
              'media',
              'websocket',
              'other'
            ]
          }
        });
      });

      await chrome.declarativeNetRequest.updateDynamicRules({
        addRules: rules
      });
    }
  } catch (error) {
    console.error('[AdBlock Pro] Error updating whitelist rules:', error);
  }
}

// ============================================
// Whitelist Helpers
// ============================================

async function getWhitelist() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.WHITELIST);
  return data[STORAGE_KEYS.WHITELIST] || [];
}

async function addToWhitelist(domain) {
  const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (!cleanDomain) return;

  const whitelist = await getWhitelist();
  if (!whitelist.includes(cleanDomain)) {
    whitelist.push(cleanDomain);
    await chrome.storage.local.set({ [STORAGE_KEYS.WHITELIST]: whitelist });
    await updateWhitelistRules();
    await notifyStateChange();
  }
}

async function removeFromWhitelist(domain) {
  const cleanDomain = domain.trim().toLowerCase();
  const whitelist = await getWhitelist();
  const index = whitelist.indexOf(cleanDomain);
  if (index > -1) {
    whitelist.splice(index, 1);
    await chrome.storage.local.set({ [STORAGE_KEYS.WHITELIST]: whitelist });
    await updateWhitelistRules();
    await notifyStateChange();
  }
}

async function checkWhitelist(url) {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    const whitelist = await getWhitelist();
    return whitelist.some(
      (domain) => hostname === domain || hostname.endsWith('.' + domain)
    );
  } catch {
    return false;
  }
}

// ============================================
// User Actions (Toggle, Pause, Whitelist)
// ============================================

async function toggleProtection() {
  const settings = await getSettings();

  if (settings.pausedUntil && settings.pausedUntil > Date.now()) {
    settings.pausedUntil = null;
    chrome.alarms.clear('checkPauseExpiry');
  }

  settings.enabled = !settings.enabled;
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
  await syncRulesets(settings);
  await notifyStateChange();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    chrome.tabs
      .sendMessage(tab.id, {
        action: 'showNotification',
        message: settings.enabled ? 'Protection Enabled' : 'Protection Disabled',
        type: settings.enabled ? 'success' : 'warning'
      })
      .catch(() => {});
  }
}

async function whitelistCurrentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return;

  try {
    const hostname = new URL(tab.url).hostname.replace(/^www\./, '');
    const whitelist = await getWhitelist();

    if (!whitelist.includes(hostname)) {
      await addToWhitelist(hostname);
      if (tab.id) {
        chrome.tabs
          .sendMessage(tab.id, {
            action: 'showNotification',
            message: `${hostname} added to whitelist`,
            type: 'success'
          })
          .catch(() => {});
      }
    } else {
      await removeFromWhitelist(hostname);
      if (tab.id) {
        chrome.tabs
          .sendMessage(tab.id, {
            action: 'showNotification',
            message: `${hostname} removed from whitelist`,
            type: 'info'
          })
          .catch(() => {});
      }
    }
  } catch (_) {}
}

// ============================================
// Message Handling Dispatcher
// ============================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((err) => {
      console.error('[AdBlock Pro] Message error:', err);
      sendResponse({ error: err.message });
    });
  return true;
});

async function handleMessage(message, sender) {
  switch (message.action) {
    case 'getStats':
      return await getStats();

    case 'getTabStats': {
      const tabId = message.tabId || sender.tab?.id;
      return await getTabStats(tabId);
    }

    case 'getSettings':
      return await getSettings();

    case 'saveSettings': {
      const newSettings = message.settings;
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: newSettings });
      await syncRulesets(newSettings);
      await notifyStateChange();
      return { success: true };
    }

    case 'updateFilter': {
      const settings = await getSettings();
      if (!settings.filters) settings.filters = { ...DEFAULT_SETTINGS.filters };
      settings.filters[message.filter] = message.value;
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
      await syncRulesets(settings);
      await notifyStateChange();
      return { success: true, settings };
    }

    case 'getExtensionStatus':
      return await getExtensionStatus();

    case 'toggleEnabled': {
      const settings = await getSettings();
      settings.enabled = !settings.enabled;
      settings.pausedUntil = null;
      chrome.alarms.clear('checkPauseExpiry');
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
      await syncRulesets(settings);
      await notifyStateChange();
      return settings;
    }

    case 'pause': {
      const pauseSettings = await getSettings();
      pauseSettings.pausedUntil = message.until;
      pauseSettings.enabled = false;
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: pauseSettings });
      schedulePauseExpiryAlarm(message.until);
      await syncRulesets(pauseSettings);
      await notifyStateChange();
      return pauseSettings;
    }

    case 'unpause': {
      const unpauseSettings = await getSettings();
      unpauseSettings.enabled = true;
      unpauseSettings.pausedUntil = null;
      chrome.alarms.clear('checkPauseExpiry');
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: unpauseSettings });
      await syncRulesets(unpauseSettings);
      await notifyStateChange();
      return unpauseSettings;
    }

    case 'getWhitelist':
      return await getWhitelist();

    case 'addToWhitelist':
      await addToWhitelist(message.domain);
      return { success: true };

    case 'removeFromWhitelist':
      await removeFromWhitelist(message.domain);
      return { success: true };

    case 'checkWhitelist':
      return { isWhitelisted: await checkWhitelist(message.url) };

    case 'resetStats':
      await chrome.storage.local.set({ [STORAGE_KEYS.STATS]: DEFAULT_STATS });
      return { success: true };

    default:
      return { error: 'Unknown action: ' + message.action };
  }
}
