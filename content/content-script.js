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

    // 1. Auto-click skip buttons (all known variants)
    const skipButtons = document.querySelectorAll(
      '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, ' +
      'button.ytp-ad-skip-button-modern, .videoAdUiSkipButton, ' +
      'button[id^="skip-button"], .ytp-ad-skip-button-slot'
    );
    skipButtons.forEach(btn => {
      try {
        if (btn.offsetParent !== null) { // Only click visible buttons
          btn.click();
          log('Auto-clicked skip button');
        }
      } catch (e) { }
    });

    // 2. Hide ad overlay containers (banners on top of video)
    const adOverlays = document.querySelectorAll(
      '.ytp-ad-overlay-container, .ytp-ad-player-overlay-instream-info, ' +
      '.ytp-ad-player-overlay, .ytp-ad-action-interstitial'
    );
    adOverlays.forEach(overlay => {
      if (overlay.style.display !== 'none') {
        overlay.style.display = 'none';
      }
    });

    // 3. Click close buttons on overlay ads
    const closeButtons = document.querySelectorAll(
      '.ytp-ad-overlay-close-button, .ytp-ad-overlay-close-container button'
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
      'ytd-popup-container[popup-container-type="TYPE_MODAL"]'
    );
    detectionElements.forEach(el => {
      const text = el.innerText || '';
      if (text.includes('Ad blockers are not allowed') || text.includes('video player will be blocked')) {
        el.style.display = 'none';
        const dismissBtn = el.querySelector('#dismiss-button, button[aria-label*="Dismiss"]');
        if (dismissBtn) dismissBtn.click();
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
      setInterval(handleYouTubeAds, 500);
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
