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

  // ============================================
  // Custom Skip Button Injection
  // ============================================

  let customSkipButtonInjected = false;
  let customSkipButton = null;
  let skipAttemptCount = 0;
  const MAX_SKIP_ATTEMPTS = 5;

  function createCustomSkipButton() {
    log('[DEBUG] createCustomSkipButton called');
    if (customSkipButtonInjected && customSkipButton && document.body.contains(customSkipButton)) {
      log('[DEBUG] Custom skip button already exists and is in DOM');
      return customSkipButton;
    }

    log('[DEBUG] Creating new custom skip button element');
    const button = document.createElement('button');
    button.id = 'adblock-pro-custom-skip-button';
    button.className = 'ytp-ad-skip-button ytp-ad-skip-button-modern';
    button.innerHTML = 'Skip Ad';
    button.setAttribute('aria-label', 'Skip Ad');
    button.setAttribute('title', 'Skip Ad');

    button.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      log('Custom skip button clicked - directly triggering native skip action');
      
      // Directly find and click the native YouTube skip button
      // Do NOT call tryToSkipAd() to avoid infinite recursion
      const nativeSkipButton = findNativeSkipButton();
      if (nativeSkipButton) {
        // Dispatch a native click event on the YouTube skip button
        const clickEvent = new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          view: window
        });
        nativeSkipButton.dispatchEvent(clickEvent);
        log('Dispatched click on native skip button');
      } else {
        // Fallback: try to find in shadow DOM
        const shadowHosts = document.querySelectorAll(
          'ytd-player, #movie_player, .html5-video-player, ' +
          'ytd-watch-flexy, ytd-app, #player, #player-container'
        );
        
        for (const host of shadowHosts) {
          if (host.shadowRoot) {
            const shadowButton = findNativeSkipButton(host.shadowRoot);
            if (shadowButton) {
              const clickEvent = new MouseEvent('click', {
                bubbles: true,
                cancelable: true,
                view: window
              });
              shadowButton.dispatchEvent(clickEvent);
              log('Dispatched click on native skip button in shadow DOM');
              break;
            }
          }
        }
      }
      
      skipAttemptCount = 0;
      hideCustomSkipButton();
    });

    return button;
  }

  function injectCustomSkipButton() {
    log('[DEBUG] injectCustomSkipButton called');
    
    const player = document.querySelector('#movie_player') ||
                   document.querySelector('.html5-video-player') ||
                   document.querySelector('#player');
    
    if (!player) {
      log('[DEBUG] Video player not found, cannot inject skip button');
      return false;
    }

    log('[DEBUG] Video player found:', player.id || player.className);

    if (customSkipButtonInjected && customSkipButton && document.body.contains(customSkipButton)) {
      log('[DEBUG] Custom skip button already injected, making visible');
      customSkipButton.style.display = 'block';
      customSkipButton.style.visibility = 'visible';
      return true;
    }

    try {
      customSkipButton = createCustomSkipButton();
      
      let adContainer = player.querySelector('.ytp-ad-player-overlay') ||
                        player.querySelector('.ytp-ad-overlay-slot') ||
                        player.querySelector('.html5-video-container');
      
      if (!adContainer) {
        log('[DEBUG] No ad container found, using player as container');
        adContainer = player;
      } else {
        log('[DEBUG] Ad container found:', adContainer.className);
      }

      if (adContainer.querySelector('#adblock-pro-custom-skip-button')) {
        log('[DEBUG] Custom button already exists in ad container');
        customSkipButtonInjected = true;
        return true;
      }

      log('[DEBUG] Appending custom skip button to ad container');
      adContainer.appendChild(customSkipButton);
      customSkipButtonInjected = true;
      log('[SUCCESS] Custom skip button injected successfully');
      return true;
    } catch (e) {
      log('[ERROR] Failed to inject custom skip button:', e);
      return false;
    }
  }

  function hideCustomSkipButton() {
    if (customSkipButton) {
      customSkipButton.style.display = 'none';
      customSkipButton.style.visibility = 'hidden';
    }
  }

  function removeCustomSkipButton() {
    if (customSkipButton && customSkipButton.parentNode) {
      customSkipButton.parentNode.removeChild(customSkipButton);
      customSkipButtonInjected = false;
      customSkipButton = null;
    }
  }

  // ============================================
  // Improved Skip Button Detection & Retry Logic
  // ============================================

  const SKIP_BUTTON_SELECTORS = [
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-standard',
    '.ytp-ad-skip-button-minipause',
    '.ytp-skip-ad-button',
    'button.ytp-ad-skip-button-modern',
    '.videoAdUiSkipButton',
    'button[id^="skip-button"]',
    '.ytp-ad-skip-button-slot',
    '.ytp-ad-skip-button-container button',
    '.ytp-ad-skip-action-button',
    '[class*="skip-button"]',
    '[class*="skip-ad"]',
    '[class*="SkipAd"]',
    'button[aria-label*="Skip"]',
    'button[aria-label*="skip"]'
  ];

  const SKIP_BUTTON_SELECTOR = SKIP_BUTTON_SELECTORS.join(', ');

  // Find native YouTube skip button (excludes custom injected button)
  function findNativeSkipButton(root = document) {
    try {
      log('[DEBUG] findNativeSkipButton called, searching in:', root === document ? 'document' : 'shadow root');
      const buttons = root.querySelectorAll(SKIP_BUTTON_SELECTOR);
      log('[DEBUG] Found', buttons.length, 'potential skip buttons');
      for (let btn of buttons) {
        // Exclude our custom injected button
        if (btn.id === 'adblock-pro-custom-skip-button') {
          log('[DEBUG] Skipping our custom button');
          continue;
        }
        log('[DEBUG] Checking button:', btn.className, btn.id, btn.textContent?.slice(0, 20));
        if (isSkipButtonVisible(btn)) {
          log('[DEBUG] Found visible skip button');
          return btn;
        }
      }
      log('[DEBUG] No visible skip button found');
    } catch (e) {
      log('[ERROR] Error finding native skip button:', e);
    }
    return null;
  }

  function findSkipButton(root = document) {
    try {
      const buttons = root.querySelectorAll(SKIP_BUTTON_SELECTOR);
      for (let btn of buttons) {
        if (isSkipButtonVisible(btn)) {
          return btn;
        }
      }
    } catch (e) {
      log('Error finding skip button:', e);
    }
    return null;
  }

  function isSkipButtonVisible(btn) {
    try {
      if (!btn) {
        log('[DEBUG] isSkipButtonVisible: button is null');
        return false;
      }
      if (btn.offsetParent === null) {
        log('[DEBUG] isSkipButtonVisible: button has no offsetParent (hidden)');
        return false;
      }
      
      const style = window.getComputedStyle(btn);
      log('[DEBUG] isSkipButtonVisible: style.display=', style.display, 'style.visibility=', style.visibility, 'style.opacity=', style.opacity);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        log('[DEBUG] isSkipButtonVisible: button is hidden via CSS');
        return false;
      }

      const rect = btn.getBoundingClientRect();
      log('[DEBUG] isSkipButtonVisible: rect=', rect.width, 'x', rect.height);
      if (rect.width === 0 || rect.height === 0) {
        log('[DEBUG] isSkipButtonVisible: button has zero dimensions');
        return false;
      }

      const text = (btn.textContent || btn.innerText || '').toLowerCase();
      log('[DEBUG] isSkipButtonVisible: button text=', text.slice(0, 50));
      if (text.includes('skip') || text.includes('überspringen') || text.includes('saltar') ||
          text.includes('ignorer') || text.includes('salta') || text.includes('skippen')) {
        log('[DEBUG] isSkipButtonVisible: found via text match');
        return true;
      }

      log('[DEBUG] isSkipButtonVisible: checking class names');
      if (btn.classList.contains('ytp-ad-skip-button') ||
          btn.classList.contains('ytp-ad-skip-button-modern') ||
          btn.classList.contains('ytp-skip-ad-button') ||
          btn.classList.contains('videoAdUiSkipButton')) {
        log('[DEBUG] isSkipButtonVisible: found via class name match');
        return true;
      }

      const ariaLabel = (btn.getAttribute('aria-label') || '').toLowerCase();
      log('[DEBUG] isSkipButtonVisible: aria-label=', ariaLabel);
      if (ariaLabel.includes('skip')) {
        log('[DEBUG] isSkipButtonVisible: found via aria-label match');
        return true;
      }

      log('[DEBUG] isSkipButtonVisible: button does not match any criteria');
      return false;
    } catch (e) {
      log('[ERROR] isSkipButtonVisible error:', e);
      return false;
    }
  }

  function clickSkipButton(btn) {
    try {
      if (!btn || !isSkipButtonVisible(btn)) {
        return false;
      }

      btn.style.pointerEvents = 'auto';
      btn.style.display = 'block';
      btn.style.visibility = 'visible';

      btn.click();
      
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window
      });
      btn.dispatchEvent(event);

      log('Successfully clicked skip button');
      skipAttemptCount = 0;
      hideCustomSkipButton();
      return true;
    } catch (e) {
      log('Error clicking skip button:', e);
      return false;
    }
  }

  function tryToSkipAd() {
    log('[DEBUG] tryToSkipAd called, skipAttemptCount=', skipAttemptCount);
    
    if (skipAttemptCount >= MAX_SKIP_ATTEMPTS) {
      log('[DEBUG] Max skip attempts reached, showing custom button');
      injectCustomSkipButton();
      skipAttemptCount = 0;
      return;
    }

    skipAttemptCount++;
    log(`[INFO] Skip attempt ${skipAttemptCount}/${MAX_SKIP_ATTEMPTS}`);

    let clicked = false;

    // Try main document - use findNativeSkipButton to exclude custom button
    const mainSkipButton = findNativeSkipButton(document);
    if (mainSkipButton) {
      log('[DEBUG] Found native skip button in main document, attempting click');
      clicked = clickSkipButton(mainSkipButton);
    } else {
      log('[DEBUG] No native skip button found in main document');
    }

    // Try shadow DOM
    if (!clicked) {
      log('[DEBUG] Trying shadow DOM for skip button');
      const shadowHosts = document.querySelectorAll(
        'ytd-player, #movie_player, .html5-video-player, ' +
        'ytd-watch-flexy, ytd-app, #player, #player-container'
      );
      log('[DEBUG] Found', shadowHosts.length, 'potential shadow hosts');
      
      shadowHosts.forEach((host, idx) => {
        if (!clicked && host.shadowRoot) {
          log('[DEBUG] Checking shadow host', idx, 'has shadowRoot');
          const shadowButton = findNativeSkipButton(host.shadowRoot);
          if (shadowButton) {
            log('[DEBUG] Found skip button in shadow DOM, attempting click');
            clicked = clickSkipButton(shadowButton);
          }
        } else if (!host.shadowRoot) {
          log('[DEBUG] Shadow host', idx, 'has no shadowRoot');
        }
      });
    }

    // Show custom button if native button not found/clicked
    if (!clicked) {
      log('[DEBUG] Native skip button not found or not clickable, injecting custom button');
      injectCustomSkipButton();
    } else {
      log('[DEBUG] Successfully clicked skip button, hiding custom button');
      hideCustomSkipButton();
    }
  }

  function handleYouTubeAds() {
    log('[DEBUG] handleYouTubeAds called');
    if (!hostname.includes('youtube.com')) {
      log('[DEBUG] Not on youtube.com, skipping');
      return;
    }
    if (isPaused) {
      log('[DEBUG] Extension is paused, skipping');
      return;
    }

    log('[INFO] Handling YouTube ads...');
    
    // Check if ad is actually playing
    const video = document.querySelector('video');
    if (video) {
      const isAd = video.classList.contains('ad-showing') ||
                   document.querySelector('.ytp-ad-player-overlay') ||
                   document.querySelector('.ytp-ad-overlay-slot');
      log('[DEBUG] Video element found, isAd=', isAd);
    } else {
      log('[DEBUG] No video element found');
    }

    // 1. Auto-click skip buttons with improved detection and retry logic
    tryToSkipAd();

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

    // 6. Handle Shadow DOM elements for modern YouTube ad formats
    // This is now handled by tryToSkipAd() with improved shadow DOM support
  }

  // ============================================
  // MutationObserver for immediate DOM change detection
  // ============================================

  function setupMutationObserver() {
    log('[DEBUG] setupMutationObserver called');
    if (!hostname.includes('youtube.com')) {
      log('[DEBUG] Not on youtube.com, skipping MutationObserver setup');
      return;
    }
    if (!document.body) {
      log('[DEBUG] Document body not available, skipping MutationObserver setup');
      return;
    }

    // Prevent double initialization
    if (setupMutationObserver.initialized) {
      log('[DEBUG] MutationObserver already initialized');
      return;
    }
    setupMutationObserver.initialized = true;

    let observerThrottle = false;
    const observer = new MutationObserver((mutations) => {
      // Throttle: run at most every 100ms
      if (observerThrottle) return;
      observerThrottle = true;
      log('[DEBUG] MutationObserver triggered, handling ads');
      setTimeout(() => {
        handleYouTubeAds();
        observerThrottle = false;
      }, 100);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });

    log('[SUCCESS] MutationObserver started for YouTube');
  }

  // ============================================
  // Initialize
  // ============================================

  async function init() {
    log('[INIT] Content script initialized on:', hostname);

    // Check if extension is paused
    await checkPauseState();

    if (isPaused) {
      log('[INIT] Extension is paused, no blocking active');
      return;
    }

    // For YouTube: immediately handle ads + MutationObserver for instant detection
    if (hostname.includes('youtube.com')) {
      log('[INIT] YouTube detected, setting up ad handling');
      // Run immediately on page load
      handleYouTubeAds();

      // Setup MutationObserver for immediate DOM change detection
      // Only if body is available (defer if needed)
      if (document.body) {
        log('[INIT] Document body available, setting up MutationObserver');
        setupMutationObserver();
      } else {
        log('[INIT] Document body not available, waiting for DOMContentLoaded');
        document.addEventListener('DOMContentLoaded', () => {
          log('[INIT] DOMContentLoaded fired, setting up ad handling');
          handleYouTubeAds();
          setupMutationObserver();
        });
      }

      // Fallback: polling at 200ms (reduced from 50ms, MutationObserver handles immediate detection)
      log('[INIT] Starting polling interval at 200ms');
      setInterval(handleYouTubeAds, 200);
    }

    log('[INIT] Blocking active (network-level + CSS)');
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
