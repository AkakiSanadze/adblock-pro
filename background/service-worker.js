// ============================================
// AdBlock Pro - Service Worker (Background)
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

const RULESET_IDS = ['main-ads', 'trackers', 'annoyances', 'malware'];

const DYNAMIC_RULE_ID_START = 10000;

// ============================================
// Event Listeners
// ============================================

chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('[AdBlock Pro] Extension installed/updated:', details.reason);

  if (details.reason === 'install') {
    await chrome.storage.local.set({
      [STORAGE_KEYS.STATS]: DEFAULT_STATS,
      [STORAGE_KEYS.WHITELIST]: [],
      [STORAGE_KEYS.SETTINGS]: {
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
      }
    });

    chrome.contextMenus.create({
      id: 'whitelist-site',
      title: 'Add to Whitelist',
      contexts: ['page', 'frame']
    });

    chrome.contextMenus.create({
      id: 'view-blocked',
      title: 'View Blocked Items',
      contexts: ['page', 'frame']
    });
  }

  await initializeState();
});

chrome.runtime.onStartup.addListener(async () => {
  console.log('[AdBlock Pro] Extension started');
  await initializeState();
});

async function initializeState() {
  const settings = await getSettings();

  const isPaused = settings.pausedUntil && settings.pausedUntil > Date.now();
  await setRulesetsEnabled(!isPaused && settings.enabled !== false);

  await updateWhitelistRules();

  // Recreate context menus (in case of update)
  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: 'whitelist-site',
      title: 'Add to Whitelist',
      contexts: ['page', 'frame']
    });
    chrome.contextMenus.create({
      id: 'view-blocked',
      title: 'View Blocked Items',
      contexts: ['page', 'frame']
    });
  } catch (e) {
    console.error('[AdBlock Pro] Error creating context menus:', e);
  }

  checkPauseExpiry();
}

// Alarm listener
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkPauseExpiry') {
    checkPauseExpiry();
  }
});

// Initialize alarm
chrome.alarms.create('checkPauseExpiry', { periodInMinutes: 0.5 });

async function checkPauseExpiry() {
  const settings = await getSettings();
  if (settings.pausedUntil && settings.pausedUntil <= Date.now()) {
    settings.enabled = true;
    settings.pausedUntil = null;
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
    await setRulesetsEnabled(true);
    console.log('[AdBlock Pro] Pause expired, protection re-enabled');

    // Notify all content scripts of pause state change
    await notifyPauseStateChange();
  }
}

// Keyboard shortcuts
chrome.commands.onCommand.addListener(async (command) => {
  console.log('[AdBlock Pro] Command received:', command);

  switch (command) {
    case 'toggle-protection':
      await toggleProtection();
      break;
    case 'whitelist-current-site':
      await whitelistCurrentSite();
      break;
  }
});

// Context menu
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  switch (info.menuItemId) {
    case 'whitelist-site':
      await whitelistCurrentSite();
      break;
    case 'view-blocked':
      chrome.action.openPopup();
      break;
  }
});

// Rule matched
chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(async (info) => {
  const settings = await getSettings();

  // Don't count if paused or disabled
  if (!settings.enabled || (settings.pausedUntil && settings.pausedUntil > Date.now())) {
    return;
  }

  const tabId = info.request.tabId;
  await incrementStats('totalBlocked');

  if (tabId && tabId !== -1) {
    await updateTabStats(tabId, info);
  }

  await updateBadge(tabId);
});

// Tab events
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'loading' && tab.url) {
    await resetTabStats(tabId);
  }

  if (changeInfo.status === 'complete' && tab.url) {
    const settings = await getSettings();

    // Check if paused
    if (settings.pausedUntil && settings.pausedUntil > Date.now()) {
      await chrome.action.setBadgeText({ tabId, text: '⏸' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#F59E0B' });
      return;
    }

    const isWhitelisted = await checkWhitelist(tab.url);
    if (isWhitelisted) {
      await chrome.action.setBadgeText({ tabId, text: '⏸' });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#F59E0B' });
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await chrome.storage.session.remove(`tab_${tabId}`);
});

// Message handler
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch(err => {
      console.error('[AdBlock Pro] Message handler error:', err);
      sendResponse({ error: err.message });
    });
  return true;
});

// ============================================
// Core Functions
// ============================================

async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return data[STORAGE_KEYS.SETTINGS] || { enabled: true, pausedUntil: null };
}

async function getExtensionStatus() {
  const settings = await getSettings();
  const now = Date.now();
  const paused = settings.pausedUntil && settings.pausedUntil > now;
  return {
    enabled: settings.enabled,
    paused,
    pausedUntil: settings.pausedUntil,
    active: settings.enabled && !paused
  };
}

async function notifyPauseStateChange() {
  const allTabs = await chrome.tabs.query({});
  allTabs.forEach(tab => {
    chrome.tabs.sendMessage(tab.id, { action: 'pauseStateChanged' }).catch(() => { });
  });
}

async function getStats() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.STATS);
  return data[STORAGE_KEYS.STATS] || DEFAULT_STATS;
}

async function incrementStats(type) {
  const stats = await getStats();
  stats[type] = (stats[type] || 0) + 1;
  // Don't double-count if type is already 'totalBlocked'
  if (type !== 'totalBlocked') {
    stats.totalBlocked = (stats.totalBlocked || 0) + 1;
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.STATS]: stats });
}

async function getTabStats(tabId) {
  const data = await chrome.storage.session.get(`tab_${tabId}`);
  return data[`tab_${tabId}`] || { blocked: 0, items: [] };
}

async function updateTabStats(tabId, info) {
  const tabStats = await getTabStats(tabId);
  tabStats.blocked++;
  tabStats.items.push({
    url: info.request.url,
    type: info.request.type,
    ruleId: info.rule.ruleId,
    timestamp: Date.now()
  });

  if (tabStats.items.length > 100) {
    tabStats.items = tabStats.items.slice(-100);
  }

  await chrome.storage.session.set({ [`tab_${tabId}`]: tabStats });
}

async function resetTabStats(tabId) {
  await chrome.storage.session.set({
    [`tab_${tabId}`]: { blocked: 0, items: [] }
  });
}

async function updateBadge(tabId) {
  if (!tabId || tabId === -1) return;

  const settings = await getSettings();

  // Check if paused
  if (settings.pausedUntil && settings.pausedUntil > Date.now()) {
    await chrome.action.setBadgeText({ tabId, text: '⏸' });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#F59E0B' });
    return;
  }

  if (!settings.showBadge) {
    await chrome.action.setBadgeText({ tabId, text: '' });
    return;
  }

  const tabStats = await getTabStats(tabId);
  const count = tabStats.blocked;

  await chrome.action.setBadgeText({
    tabId,
    text: count > 0 ? count.toString() : ''
  });

  await chrome.action.setBadgeBackgroundColor({
    tabId,
    color: '#4F46E5'
  });
}

// ============================================
// Ruleset Management
// ============================================

async function setRulesetsEnabled(enabled) {
  try {
    if (enabled) {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        enableRulesetIds: RULESET_IDS
      });
      console.log('[AdBlock Pro] Rulesets enabled');
    } else {
      await chrome.declarativeNetRequest.updateEnabledRulesets({
        disableRulesetIds: RULESET_IDS
      });
      console.log('[AdBlock Pro] Rulesets disabled');
    }
  } catch (error) {
    console.error('[AdBlock Pro] Error updating rulesets:', error);
  }
}

async function updateWhitelistRules() {
  const whitelist = await getWhitelist();

  try {
    const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
    const existingIds = existingRules.map(r => r.id);

    if (existingIds.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existingIds
      });
    }

    if (whitelist.length > 0) {
      const rules = whitelist.map((domain, index) => ({
        id: DYNAMIC_RULE_ID_START + index,
        priority: 200,
        action: { type: 'allow' },
        condition: {
          urlFilter: `||${domain}^`,
          resourceTypes: ['main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'media', 'websocket', 'other']
        }
      }));

      await chrome.declarativeNetRequest.updateDynamicRules({
        addRules: rules
      });
      console.log('[AdBlock Pro] Whitelist rules updated for', whitelist.length, 'domains');
    }
  } catch (error) {
    console.error('[AdBlock Pro] Error updating whitelist rules:', error);
  }
}

// ============================================
// Keyboard Shortcut Handlers
// ============================================

async function toggleProtection() {
  const settings = await getSettings();

  // If paused, cancel pause
  if (settings.pausedUntil && settings.pausedUntil > Date.now()) {
    settings.pausedUntil = null;
  }

  settings.enabled = !settings.enabled;
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });

  await setRulesetsEnabled(settings.enabled);
  await notifyPauseStateChange();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    await chrome.tabs.sendMessage(tab.id, {
      action: 'showNotification',
      message: settings.enabled ? 'Protection Enabled' : 'Protection Disabled',
      type: settings.enabled ? 'success' : 'warning'
    }).catch(() => { });
  }
}

async function whitelistCurrentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return;

  try {
    const hostname = new URL(tab.url).hostname.replace('www.', '');
    const whitelist = await getWhitelist();

    if (!whitelist.includes(hostname)) {
      whitelist.push(hostname);
      await chrome.storage.local.set({ [STORAGE_KEYS.WHITELIST]: whitelist });
      await updateWhitelistRules();

      await chrome.tabs.sendMessage(tab.id, {
        action: 'showNotification',
        message: `${hostname} added to whitelist`,
        type: 'success'
      }).catch(() => { });
    }
  } catch (e) { }
}

// ============================================
// Whitelist Functions
// ============================================

async function getWhitelist() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.WHITELIST);
  return data[STORAGE_KEYS.WHITELIST] || [];
}

async function addToWhitelist(domain) {
  const whitelist = await getWhitelist();
  if (!whitelist.includes(domain)) {
    whitelist.push(domain);
    await chrome.storage.local.set({ [STORAGE_KEYS.WHITELIST]: whitelist });
    await updateWhitelistRules();
  }
}

async function removeFromWhitelist(domain) {
  const whitelist = await getWhitelist();
  const index = whitelist.indexOf(domain);
  if (index > -1) {
    whitelist.splice(index, 1);
    await chrome.storage.local.set({ [STORAGE_KEYS.WHITELIST]: whitelist });
    await updateWhitelistRules();
  }
}

async function checkWhitelist(url) {
  try {
    const hostname = new URL(url).hostname;
    const whitelist = await getWhitelist();
    return whitelist.some(domain =>
      hostname === domain || hostname.endsWith('.' + domain)
    );
  } catch {
    return false;
  }
}

// ============================================
// Message Handler
// ============================================

async function handleMessage(message, sender) {
  switch (message.action) {
    case 'getStats':
      return await getStats();

    case 'getTabStats':
      const tabId = message.tabId || sender.tab?.id;
      return await getTabStats(tabId);

    case 'getSettings':
      return await getSettings();

    case 'getExtensionStatus':
      return await getExtensionStatus();

    case 'toggleEnabled':
      const settings = await getSettings();
      settings.enabled = !settings.enabled;
      settings.pausedUntil = null;
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
      await setRulesetsEnabled(settings.enabled);
      await notifyPauseStateChange();
      return settings;

    case 'pause':
      const pauseSettings = await getSettings();
      pauseSettings.pausedUntil = message.until;
      pauseSettings.enabled = false;
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: pauseSettings });
      await setRulesetsEnabled(false);
      await notifyPauseStateChange();
      return pauseSettings;

    case 'unpause':
      const unpauseSettings = await getSettings();
      unpauseSettings.enabled = true;
      unpauseSettings.pausedUntil = null;
      await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: unpauseSettings });
      await setRulesetsEnabled(true);
      await notifyPauseStateChange();
      return unpauseSettings;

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

    case 'reloadWhitelist':
      await updateWhitelistRules();
      return { success: true };

    case 'resetStats':
      await chrome.storage.local.set({ [STORAGE_KEYS.STATS]: DEFAULT_STATS });
      return { success: true };

    default:
      return { error: 'Unknown action' };
  }
}

console.log('[AdBlock Pro] Service worker loaded');
