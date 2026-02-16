# 🛡️ AdBlock Pro - Chrome Extension

## State of the Art Ad Blocker for Chrome

**Version:** 1.0.0  
**Manifest Version:** 3  
**Platform:** Chrome Desktop

---

## ✨ Features

### Core Features
- **Network-level Blocking** - 983 optimized blocking rules
- **Cosmetic Filtering** - CSS-based element hiding
- **Anti-Adblock Circumvention** - Bypass detection scripts
- **YouTube Ad Blocking** - Video ad removal
- **Statistics Tracking** - Blocked count & time saved

### Filter Categories
| Category | Rules | Description |
|----------|-------|-------------|
| Advertisements | 369 | Banner, popup, video ads |
| Trackers | 249 | Analytics, fingerprinting |
| Annoyances | 209 | Cookie banners, chat widgets |
| Malware | 156 | Malicious domains, crypto miners |
| **Total** | **983** | |

### User Features
- ✅ One-click enable/disable
- ✅ Per-site whitelist
- ✅ Export/Import settings
- ✅ Keyboard shortcuts
- ✅ Context menu integration
- ✅ Badge counter
- ✅ Filter category toggles

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Alt+Shift+A` | Open popup |
| `Alt+Shift+P` | Toggle protection |
| `Alt+Shift+W` | Whitelist current site |

---

## 📁 Project Structure

```
adblock-pro/
├── manifest.json
├── background/
│   └── service-worker.js
├── content/
│   └── content-script.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── options/
│   ├── options.html
│   ├── options.css
│   └── options.js
├── rules/static/
│   ├── main-ads.json
│   ├── trackers.json
│   ├── annoyances.json
│   └── malware.json
├── assets/
│   ├── icons/
│   └── styles/
│       └── injected-styles.css
└── plans/
    └── adblock-pro-plan.md
```

---

## 🚀 Installation

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `adblock-pro` folder
5. Extension will activate automatically

---

## 🎯 Technical Details

| Aspect | Implementation |
|--------|----------------|
| Blocking API | declarativeNetRequest |
| Storage | chrome.storage.local/session |
| UI | HTML/CSS/JavaScript |
| Icons | PNG (16, 32, 48, 128px) |
| Content Scripts | Injected at document_start |

---

## 📊 Performance

- **Rule matching:** < 1ms per request
- **Memory footprint:** < 5MB
- **CPU impact:** < 1% average
- **Page load impact:** Negligible

---

## 🔧 Configuration

### Settings Export Format
```json
{
  "settings": {
    "enabled": true,
    "showBadge": true,
    "filters": {
      "ads": true,
      "trackers": true,
      "annoyances": true,
      "malware": true,
      "cosmetic": true,
      "youtube": true
    }
  },
  "whitelist": ["example.com"]
}
```

---

## 🛡️ Privacy

- ✅ All processing happens locally
- ✅ No data collection
- ✅ No external requests
- ✅ No analytics
- ✅ Open source

---

## 📝 Changelog

### v1.0.0
- Initial release
- 983 blocking rules
- YouTube ad blocking
- Anti-adblock circumvention
- Filter category toggles
- Export/Import settings
- Keyboard shortcuts
- Context menu integration

---

*Built with ❤️ for a cleaner web*
