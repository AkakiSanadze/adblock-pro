# Changelog

All notable changes to the AdBlock Pro project will be documented in this file.

## [1.1.0] - 2026-10-24

### Added
- **YouTube Hybrid Fast-Forward & Smart Auto-Skip** (`content/content-script.js`):
  - Detects ad playback and applies immediate 16x fast-forwarding (`video.playbackRate = 16.0`).
  - Mutes ad audio instantly (`video.muted = true`) to prevent user interruption.
  - Automatically advances playback time to video end (`video.currentTime = video.duration - 0.1`).
  - Automatically restores normal playback speed and audio when regular video resumes.
  - Enhanced native & shadow DOM skip button auto-clicker.
  - Automatically dismisses YouTube "Ad blockers are not allowed" enforcement modals.
- **MAIN-World Scriptlet Injection** (`content/scriptlets.js`):
  - Injected at `document_start` into page MAIN world context (`world: "MAIN"`).
  - Neutralizes common anti-adblock detection scripts (e.g., `window.canRunAds`, `window.isAdBlockActive`, BlockAdBlock, FuckAdBlock, Google Ad stubs).
- **Rule Set Expansion to 24,010 Rules**:
  - `main-ads.json`: 12,010 rules (from EasyList + essential CDN/YouTube allows).
  - `trackers.json`: 7,500 rules (from EasyPrivacy analytics and telemetry lists).
  - `annoyances.json`: 2,000 rules (cookie notices, newsletter traps, floating widgets).
  - `malware.json`: 2,500 rules (scareware, crypto-miners, malicious ad servers).

### Improved & Fixed
- **Granular DNR Ruleset Synchronization** (`background/service-worker.js` & `options/options.js`):
  - Options category toggles now directly control individual declarativeNetRequest rulesets (`main-ads`, `trackers`, `annoyances`, `malware`).
  - `saveSettings` and `updateFilter` actions now notify background worker to update active rulesets in real time.
- **Whitelisting Enhancement** (`background/service-worker.js`):
  - Dual dynamic rules per whitelisted domain: `allowAllRequests` for frame sub-requests + `allow` for direct domain navigation.
- **Performance & Production Cleanup**:
  - Removed hundreds of repetitive debug `console.log` statements throughout content and background scripts.
  - Replaced indiscriminate `document.body` mutation monitoring with targeted `#movie_player` container observer and event-driven video listeners.
  - Optimized pause expiration using precision Chrome alarms (`when: timestamp`) instead of 30-second interval polling.
- **Cosmetic Filtering Gating** (`assets/styles/injected-styles.css`):
  - Wrapped all cosmetic hiding rules in `:root:not(.adblock-pro-disabled)` so whitelisted and paused pages immediately show proper layouts.



### Fixed

#### Critical Bug Fixes
- **Filter Toggle Bug** (`options/options.js:191`): Fixed `updateRulesets()` function to use separate, mutually exclusive API calls instead of passing both `enableRulesetIds` and `disableRulesetIds` simultaneously to Chrome's declarativeNetRequest API.

- **Memory Leak** (`popup/popup.js:153`): Added cleanup handler that clears the `pauseTimeout` interval when the popup window closes, preventing memory leaks.

- **Error Handling** (`background/service-worker.js:197`): Added try-catch error handling to the message handler to ensure `sendResponse` is always called, even when errors occur.

#### False Positive Fixes
- **Overly Broad URL Patterns** (`rules/static/malware.json:852`): Removed 8 overly broad wildcard patterns that were blocking legitimate websites:
  - `*malware*` - was blocking security research sites
  - `*virus*` - was blocking antivirus vendor sites
  - `*trojan*` - was blocking security documentation
  - `*ransomware*` - was blocking news articles
  - `*spyware*` - was blocking security research
  - `*phishing*` - was blocking anti-phishing educational content
  - `*scam*` - was blocking scam awareness sites
  - `*fraud*` - was blocking fraud prevention resources

- **Overly Broad Pattern** (`rules/static/annoyances.json:2098`): Removed `*popup*` pattern that was breaking legitimate website functionality.

### Enhanced

#### YouTube Ad Blocking Improvements
- **Network Rules** (`rules/static/main-ads.json`): Added 10 new blocking rules for YouTube ad endpoints:
  - `*youtube.com/ptracking*` - blocks pixel tracking
  - `*youtube.com/record_heartbeat*` - blocks heartbeat tracking
  - `*youtube.com/api/stats/atr` - blocks ad tracking requests
  - `*youtube.com/api/stats/watchtime*ad*` - blocks ad watchtime stats
  - `*youtube.com/pagead/log_impression*` - blocks impression logging
  - `*youtube.com/pagead/log_click*` - blocks click logging
  - `*youtube.com/pcs/activeview*` - blocks ActiveView measurement
  - `*doubleclick.net/activity*` and `*doubleclick.net/view*` - blocks DoubleClick tracking
  - `*googleads4.g.doubleclick.net*` - blocks Google Ads domain

- **Content Script** (`content/content-script.js`): Enhanced `handleYouTubeAds()` function:
  - Faster detection interval (500ms → 250ms)
  - Expanded skip button selectors for 2024 YouTube UI variants
  - Additional overlay and close button selectors
  - Enhanced anti-adblock popup detection
  - New video-level ad container hiding

- **CSS Rules** (`assets/styles/injected-styles.css`): Added comprehensive CSS blocking:
  - Video player overlay containers
  - New 2024 ad format renderers
  - Ad attribution banners
  - Full-screen ad overlays
  - YouTube Shorts ads (`[is-ad]` attribute selectors)
  - Ad metadata in video lists using `:has()` pseudo-class

### Files Modified
- `options/options.js` - Fixed filter toggle bug
- `popup/popup.js` - Fixed memory leak
- `background/service-worker.js` - Added error handling
- `rules/static/malware.json` - Removed broad patterns
- `rules/static/annoyances.json` - Removed broad patterns
- `rules/static/main-ads.json` - Added 10 YouTube rules
- `content/content-script.js` - Enhanced YouTube handling
- `assets/styles/injected-styles.css` - Added YouTube CSS rules
- `CHANGELOG.md` - New file documenting changes

---

## [1.0.0] - Initial Release

### Features
- Network-level ad blocking using declarativeNetRequest API
- Tracker protection (Google Analytics, Facebook Pixel, Hotjar, etc.)
- Annoyance blocking (cookie banners, chat widgets, popups)
- Malware protection
- YouTube ad handling (auto-skip, hide overlays)
- Statistics tracking with badge counter
- Per-site whitelist management
- Pause functionality (timed or indefinite)
- Export/Import settings
- Keyboard shortcuts and context menus
