// ============================================
// AdBlock Pro - Anti-Adblock Defeater Scriptlet
// Injected into MAIN world at document_start
// ============================================

(function () {
  'use strict';

  // Prevent multiple injections
  if (window.__adblock_pro_scriptlet__) return;
  window.__adblock_pro_scriptlet__ = true;

  // Positive flags (true means ads can run or adblock is NOT present)
  const positiveFlags = [
    'canRunAds',
    'canRunAd',
    'adsAllowed',
    'noAdBlock'
  ];

  positiveFlags.forEach((prop) => {
    try {
      Object.defineProperty(window, prop, {
        get: () => true,
        set: () => {},
        configurable: true
      });
    } catch (_) {}
  });

  // Negative flags (false means adblock is NOT active/detected)
  const negativeFlags = [
    'adblock',
    'adBlocker',
    'adblocker',
    'isAdBlockActive',
    'isAdBlockerActive',
    'adblockPresent',
    'hasAdBlock',
    'isAdBlocked',
    'adBlockerDetected',
    'adBlockDetected'
  ];

  negativeFlags.forEach((prop) => {
    try {
      Object.defineProperty(window, prop, {
        get: () => false,
        set: () => {},
        configurable: true
      });
    } catch (_) {}
  });

  // 2. Dummy Google AdSense & Publisher Objects
  if (!window.google_ad_client) {
    try {
      window.google_ad_client = 'ca-pub-0000000000000000';
    } catch (_) {}
  }

  // Google Tag Manager / Publisher Tag stub
  if (!window.googletag) {
    const dummySlot = {
      addService: () => dummySlot,
      defineSizeMapping: () => dummySlot,
      setCollapseEmptyDiv: () => dummySlot,
      setTargeting: () => dummySlot,
      clearTargeting: () => dummySlot
    };

    window.googletag = {
      cmd: [],
      apiReady: true,
      pubads: () => ({
        addEventListener: () => {},
        clear: () => {},
        clearCategoryExclusions: () => {},
        clearTagging: () => {},
        clearTargeting: () => {},
        collapseEmptyDivs: () => {},
        disableInitialLoad: () => {},
        display: () => {},
        enableAsyncRendering: () => {},
        enableLazyLoad: () => {},
        enableSingleRequest: () => {},
        enableVideoAds: () => {},
        get: () => null,
        getAttributeKeys: () => [],
        getTargeting: () => [],
        getTargetingKeys: () => [],
        refresh: () => {},
        set: () => {},
        setCategoryExclusion: () => {},
        setCentering: () => {},
        setCookieOptions: () => {},
        setPrivacySettings: () => {},
        setPublisherProvidedId: () => {},
        setRequestNonPersonalizedAds: () => {},
        setSafeFrameConfig: () => {},
        setTargeting: () => {},
        setVideoContent: () => {}
      }),
      defineSlot: () => dummySlot,
      defineOutOfPageSlot: () => dummySlot,
      destroySlots: () => {},
      display: () => {},
      enableServices: () => {},
      getVersion: () => '1.0.0',
      sizeMapping: () => ({
        addSize: () => {},
        build: () => []
      })
    };
  }

  // 3. Neutralize FuckAdBlock / BlockAdBlock
  const nullFunction = function () {
    return this;
  };

  const fakeDetector = {
    check: nullFunction,
    clearEvent: nullFunction,
    emitEvent: nullFunction,
    on: function (detected, fn) {
      if (!detected && typeof fn === 'function') {
        try { fn(); } catch (_) {}
      }
      return this;
    },
    onDetected: nullFunction,
    onNotDetected: function (fn) {
      if (typeof fn === 'function') {
        try { setTimeout(fn, 1); } catch (_) {}
      }
      return this;
    },
    setOption: nullFunction
  };

  ['BlockAdBlock', 'FuckAdBlock', 'SniffAdBlock'].forEach((name) => {
    try {
      window[name] = function () { return fakeDetector; };
      window[name].prototype = fakeDetector;
      const instanceName = name.charAt(0).toLowerCase() + name.slice(1);
      window[instanceName] = fakeDetector;
    } catch (_) {}
  });

  // 4. YouTube specific anti-adblock neutralization & native player hooks
  if (window.location.hostname.includes('youtube.com')) {
    // Intercept ytcfg if present or intercept its set calls
    try {
      const originalYtcfg = window.ytcfg;
      Object.defineProperty(window, 'ytcfg', {
        get: () => originalYtcfg,
        set: (val) => {
          if (val && typeof val.set === 'function') {
            const origSet = val.set;
            val.set = function (key, value) {
              if (key === 'EXPERIMENT_FLAGS' && value) {
                // Disable adblock detection experiments
                value.web_enable_ab_testing = false;
                value.web_ad_playback_enforcement = false;
              }
              return origSet.apply(this, arguments);
            };
          }
          originalYtcfg = val;
        },
        configurable: true
      });
    } catch (_) {}

    // Native player skipAd & fast-forward in MAIN world
    const handleYouTubeInMainWorld = () => {
      const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
      if (!player) return;

      const isAd = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
      if (isAd) {
        // 1. Try native skipAd() API if provided by YouTube
        if (typeof player.skipAd === 'function') {
          try { player.skipAd(); } catch (_) {}
        }

        // 2. Fast forward and mute video in MAIN world
        const video = player.querySelector('video') || document.querySelector('video');
        if (video) {
          try {
            if (!video.muted) video.muted = true;
            if (video.playbackRate !== 16.0) video.playbackRate = 16.0;
            if (Number.isFinite(video.duration) && video.duration > 0) {
              const target = Math.max(0, video.duration - 0.1);
              if (video.currentTime < target) {
                video.currentTime = target;
              }
            } else {
              video.currentTime = 999999;
            }
          } catch (_) {}
        }
      }
    };

    setInterval(handleYouTubeInMainWorld, 200);
  }
})();
