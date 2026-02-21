// ============================================
// AdBlock Pro - Content Script
// Brave-style: No DOM manipulation, CSS-only
// ============================================

(function () {
  'use strict';

  const hostname = window.location.hostname;
  let isPaused = false;

  // ============================================
  // Helper Functions
  // ============================================

  function log(...args) {
    console.log('[AdBlock Pro]', ...args);
  }

  async function checkPauseState() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getSettings' });
      const settings = response || {};
      isPaused = !settings.enabled || (settings.pausedUntil && settings.pausedUntil > Date.now());
      return isPaused;
    } catch (e) {
      return false;
    }
  }

  // ============================================
  // YouTube Ad Handling (non-invasive)
  // Auto-skip + overlay hiding, NO video manipulation
  // ============================================

  function handleYouTubeAds() {
    if (!hostname.includes('youtube.com')) return;
    if (isPaused) return;

    // 1. Auto-click skip buttons (all known variants including new 2024 selectors)
    const skipButtons = document.querySelectorAll(
      '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, ' +
      'button.ytp-ad-skip-button-modern, .videoAdUiSkipButton, ' +
      'button[id^="skip-button"], .ytp-ad-skip-button-slot, ' +
      '.ytp-ad-skip-button-container button, .ytp-ad-skip-action-button, ' +
      '[class*="skip-button"], [class*="skip-ad"]'
    );
    skipButtons.forEach(btn => {
      try {
        if (btn.offsetParent !== null) {
          btn.click();
          log('Auto-clicked skip button');
        }
      } catch (e) { }
    });

    // 2. Hide ad overlay containers (banners on top of video)
    const adOverlays = document.querySelectorAll(
      '.ytp-ad-overlay-container, .ytp-ad-player-overlay-instream-info, ' +
      '.ytp-ad-player-overlay, .ytp-ad-action-interstitial, ' +
      '.ytp-ad-image-overlay, .ytp-ad-text-overlay, ' +
      '.ytp-ad-player-overlay-scroll, .ytp-ad-player-overlay-instream-info-section'
    );
    adOverlays.forEach(overlay => {
      if (overlay.style.display !== 'none') {
        overlay.style.display = 'none';
      }
    });

    // 3. Click close buttons on overlay ads
    const closeButtons = document.querySelectorAll(
      '.ytp-ad-overlay-close-button, .ytp-ad-overlay-close-container button, ' +
      'button[class*="overlay-close"]'
    );
    closeButtons.forEach(btn => {
      try {
        if (btn.offsetParent !== null) {
          btn.click();
          log('Closed overlay ad');
        }
      } catch (e) { }
    });

    // 4. Dismiss anti-adblock enforcement popups
    const detectionElements = document.querySelectorAll(
      'ytd-enforcement-message-view-model, ' +
      'ytd-popup-container[popup-container-type="TYPE_MODAL"], ' +
      'tp-yt-iron-overlay, ' +
      '[class*="adblock-notice"], [class*="ad-block-notice"], ' +
      '[class*="adblocker-notice"], [class*="ad_blocker"]'
    );
    detectionElements.forEach(el => {
      const text = el.innerText || '';
      if (text.includes('Ad blockers are not allowed') ||
          text.includes('video player will be blocked') ||
          text.includes('ad blocker') ||
          text.includes('Adblocker')) {
        el.style.display = 'none';
        const dismissBtn = el.querySelector('#dismiss-button, button[aria-label*="Dismiss"], button[class*="dismiss"]');
        if (dismissBtn) dismissBtn.click();
      }
    });

    // 5. Hide video-level ad containers
    const videoAdContainers = document.querySelectorAll(
      '.ytp-ad-player-overlay-instream-info, ' +
      '.ytp-ad-player-overlay-instream-info-section, ' +
      '.ytp-ad-text-overlay, ' +
      '.ytp-ad-image-overlay, ' +
      '.ytp-ad-module, ' +
      '.ytp-ad-overlay-slot'
    );
    videoAdContainers.forEach(el => {
      if (el.style.display !== 'none') {
        el.style.display = 'none';
      }
    });
  }

  // ============================================
  // Initialize
  // ============================================

  async function init() {
    log('Content script initialized on:', hostname);

    // Check if extension is paused
    await checkPauseState();

    if (isPaused) {
      log('Extension is paused, no blocking active');
      return;
    }

    // For YouTube: periodically handle ads (auto-skip, overlay hiding)
    if (hostname.includes('youtube.com')) {
      setInterval(handleYouTubeAds, 250);
    }

    log('Blocking active (network-level + CSS)');
  }

  // Message listener for pause/unpause updates
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'pauseStateChanged') {
      checkPauseState();
    }
  });

  // Start
  init();
})();
