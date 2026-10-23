// ============================================
// AdBlock Pro - Content Script
// Hybrid YouTube Ad Handling + Cosmetic Filter
// ============================================

(function () {
  'use strict';

  const hostname = window.location.hostname;
  let isProtectionActive = true;
  let isYouTube = hostname.includes('youtube.com');

  // YouTube ad handling state
  let isAdPlaying = false;
  let previousPlaybackRate = 1.0;
  let previousMutedState = false;
  let attachedVideo = null;
  let playerObserver = null;

  // ============================================
  // Settings & Status Management
  // ============================================

  async function checkProtectionState() {
    try {
      const [status, whitelist] = await Promise.all([
        chrome.runtime.sendMessage({ action: 'getExtensionStatus' }),
        chrome.runtime.sendMessage({ action: 'checkWhitelist', url: window.location.href })
      ]);

      const active = status && status.active;
      const whitelisted = whitelist && whitelist.isWhitelisted;

      isProtectionActive = active && !whitelisted;

      if (!isProtectionActive) {
        document.documentElement.classList.add('adblock-pro-disabled');
        restoreNormalVideo();
      } else {
        document.documentElement.classList.remove('adblock-pro-disabled');
      }

      return isProtectionActive;
    } catch (_) {
      return isProtectionActive;
    }
  }

  // ============================================
  // YouTube Skip Button Selectors & Helpers
  // ============================================

  const SKIP_SELECTORS = [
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
    'button[aria-label*="Skip" i]',
    'button[aria-label*="skip" i]'
  ];

  function findNativeSkipButton(root = document) {
    try {
      for (const selector of SKIP_SELECTORS) {
        const btn = root.querySelector(selector);
        if (btn && btn.offsetParent !== null) {
          return btn;
        }
      }
    } catch (_) {}
    return null;
  }

  function triggerClick(btn) {
    if (!btn) return false;
    try {
      btn.style.pointerEvents = 'auto';
      btn.click();
      const mouseEvent = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window
      });
      btn.dispatchEvent(mouseEvent);
      return true;
    } catch (_) {
      return false;
    }
  }

  function tryClickAnySkipButton() {
    // 1. Check in standard document
    const mainBtn = findNativeSkipButton(document);
    if (mainBtn && triggerClick(mainBtn)) return true;

    // 2. Check in Shadow DOM hosts
    const shadowHosts = document.querySelectorAll(
      'ytd-player, #movie_player, .html5-video-player, ytd-watch-flexy, #player'
    );
    for (const host of shadowHosts) {
      if (host.shadowRoot) {
        const shadowBtn = findNativeSkipButton(host.shadowRoot);
        if (shadowBtn && triggerClick(shadowBtn)) return true;
      }
    }

    return false;
  }

  // ============================================
  // YouTube Hybrid Fast-Forward & Skip Logic
  // ============================================

  function isAdCurrentlyActive(player) {
    if (!player) return false;
    if (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')) {
      return true;
    }
    if (document.querySelector('.ytp-ad-player-overlay, .ytp-ad-overlay-slot')) {
      return true;
    }
    const adModule = document.querySelector('.ytp-ad-module');
    if (adModule && adModule.childElementCount > 0) {
      return true;
    }
    return false;
  }

  function accelerateAd(video) {
    if (!video) return;

    if (!isAdPlaying) {
      isAdPlaying = true;
      // Save original user state before tampering
      previousPlaybackRate = (video.playbackRate && video.playbackRate > 0 && video.playbackRate <= 2)
        ? video.playbackRate
        : 1.0;
      previousMutedState = video.muted;
    }

    // Mute ad immediately to prevent loud interruptions
    if (!video.muted) {
      video.muted = true;
    }

    // Set maximum playback rate (16x is Chrome's stable max)
    if (video.playbackRate !== 16.0) {
      video.playbackRate = 16.0;
    }

    // Jump to the end if duration is valid and finite
    if (Number.isFinite(video.duration) && video.duration > 0) {
      const nearEnd = Math.max(0, video.duration - 0.1);
      if (video.currentTime < nearEnd) {
        video.currentTime = nearEnd;
      }
    }

    // Immediately attempt to click any available skip button
    tryClickAnySkipButton();
  }

  function restoreNormalVideo() {
    if (!isAdPlaying) return;
    isAdPlaying = false;

    const video = document.querySelector('video');
    if (video) {
      video.playbackRate = previousPlaybackRate || 1.0;
      video.muted = previousMutedState;
    }
  }

  function dismissAntiAdblockModals() {
    // 1. YouTube anti-adblock enforcement dialogs
    const modals = document.querySelectorAll(
      'ytd-enforcement-message-view-model, ytd-popup-container[popup-container-type="TYPE_MODAL"], tp-yt-iron-overlay'
    );
    modals.forEach((modal) => {
      const text = (modal.innerText || '').toLowerCase();
      if (
        text.includes('ad blockers are not allowed') ||
        text.includes('video player will be blocked') ||
        text.includes('ad blocker')
      ) {
        modal.style.display = 'none';
        const dismissBtn = modal.querySelector('#dismiss-button, button[aria-label*="Dismiss" i]');
        if (dismissBtn) dismissBtn.click();
      }
    });

    // 2. Hide in-video banner/ad overlays
    const overlays = document.querySelectorAll(
      '.ytp-ad-overlay-container, .ytp-ad-player-overlay-instream-info, .ytp-ad-text-overlay, .ytp-ad-image-overlay'
    );
    overlays.forEach((el) => {
      if (el.style.display !== 'none') {
        el.style.display = 'none';
      }
    });

    // 3. Close banner overlay close buttons
    const closeBtns = document.querySelectorAll('.ytp-ad-overlay-close-button, button[class*="overlay-close"]');
    closeBtns.forEach((btn) => {
      if (btn.offsetParent !== null) {
        btn.click();
      }
    });
  }

  function handleYouTubeAds() {
    if (!isYouTube || !isProtectionActive) return;

    const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
    const video = document.querySelector('video');

    if (player && isAdCurrentlyActive(player)) {
      accelerateAd(video);
      dismissAntiAdblockModals();
    } else if (isAdPlaying) {
      restoreNormalVideo();
    }

    // Always dismiss static/modal banners on page
    dismissAntiAdblockModals();
  }

  function bindVideoEvents() {
    const video = document.querySelector('video');
    if (!video || video === attachedVideo) return;

    attachedVideo = video;
    video.addEventListener('timeupdate', () => {
      if (isYouTube && isProtectionActive) {
        const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
        if (player && isAdCurrentlyActive(player)) {
          accelerateAd(video);
        } else if (isAdPlaying) {
          restoreNormalVideo();
        }
      }
    });

    video.addEventListener('ended', () => {
      if (isAdPlaying) {
        restoreNormalVideo();
      }
    });
  }

  function setupYouTubeObserver() {
    if (playerObserver) return;

    let throttleTimeout = null;
    const onMutation = () => {
      if (throttleTimeout) return;
      throttleTimeout = setTimeout(() => {
        throttleTimeout = null;
        bindVideoEvents();
        handleYouTubeAds();
      }, 100);
    };

    const target = document.body || document.documentElement;
    if (!target) return;

    playerObserver = new MutationObserver(onMutation);
    playerObserver.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'src']
    });
  }

  // ============================================
  // Notifications Overlay (UI feedback)
  // ============================================

  function showNotification(message, type = 'info') {
    const existing = document.getElementById('adblock-pro-notification');
    if (existing) existing.remove();

    const banner = document.createElement('div');
    banner.id = 'adblock-pro-notification';
    banner.textContent = `🛡️ AdBlock Pro: ${message}`;
    banner.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 2147483647;
      padding: 12px 20px;
      background: ${type === 'success' ? '#10B981' : type === 'warning' ? '#F59E0B' : '#4F46E5'};
      color: #FFFFFF;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 14px;
      font-weight: 500;
      border-radius: 8px;
      box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.3);
      pointer-events: none;
      transition: opacity 0.3s ease, transform 0.3s ease;
      opacity: 0;
      transform: translateY(10px);
    `;

    document.body.appendChild(banner);
    requestAnimationFrame(() => {
      banner.style.opacity = '1';
      banner.style.transform = 'translateY(0)';
    });

    setTimeout(() => {
      banner.style.opacity = '0';
      banner.style.transform = 'translateY(10px)';
      setTimeout(() => banner.remove(), 300);
    }, 2500);
  }

  // ============================================
  // Initialization & Message Listeners
  // ============================================

  async function init() {
    await checkProtectionState();

    if (isYouTube) {
      bindVideoEvents();
      handleYouTubeAds();

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
          bindVideoEvents();
          setupYouTubeObserver();
          handleYouTubeAds();
        });
      } else {
        setupYouTubeObserver();
      }

      // Responsive fallback interval (400ms)
      setInterval(() => {
        bindVideoEvents();
        handleYouTubeAds();
      }, 400);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.action) {
      case 'pauseStateChanged':
      case 'protectionToggled':
        checkProtectionState();
        break;
      case 'showNotification':
        showNotification(message.message, message.type);
        break;
    }
  });

  init();
})();
