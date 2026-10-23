# AdBlock Pro 🛡️

**AdBlock Pro** is a high-performance, lightweight ad blocker extension for Google Chrome. It uses the modern Manifest V3 `declarativeNetRequest` API to block ads and trackers at the network level without compromising website performance or integrity.

![AdBlock Pro Banner](assets/icons/icon128.png)

## ✨ Features

- **Network-Level Blocking:** Blocks 99%+ of ads and trackers before they even load using 24,000+ optimized rules from EasyList, EasyPrivacy, and Fanboy.
- **Visual Cleanliness:** Hides ad containers and placeholders using precise CSS injection with automatic whitelist awareness.
- **YouTube Hybrid Fast-Forward:** Instant auto-skipping and smart 16x fast-forward with audio muting and anti-adblock modal dismissal.
- **Anti-Adblock Defeater:** MAIN-world scriptlet injection that neutralizes ad blocker detection scripts seamlessly.
- **Privacy First:** Blocks invisible trackers, session recorders, and analytics scripts that monitor your browsing habits.
- **Lightweight & High Performance:** Minimal memory and CPU footprint with zero console pollution and optimized Chrome event alarms.
- **Open Source:** Transparent code, no hidden data collection.

## 🚀 Installation

### From Source (Developer Mode)

1. Clone this repository:
   ```bash
   git clone https://github.com/akakisanadze/adblock-pro.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **"Developer mode"** in the top-right corner.
4. Click **"Load unpacked"**.
5. Select the `adblock-pro` directory you just cloned.

## 📖 Usage

- **Toggle Protection:** Click the extension icon to pause or resume blocking.
- **Whitelist Sites:** Use the "Whitelist this site" button to allow ads on specific websites.
- **Statistics:** View how many ads and trackers have been blocked in the current session.
- **Settings:** Customize blocking rules (Ads, Trackers, Annoyances, Malware) in the settings page.

## 🛠️ Project Structure

- `manifest.json` - Extension configuration (Manifest V3).
- `background/` - Service worker for background tasks (stats, settings).
- `content/` - Content scripts for page interaction (YouTube skipping, standard ad handling).
- `popup/` - Source code for the extension popup UI.
- `options/` - Source code for the settings page.
- `rules/` - Declarative Net Request rule definitions (`main-ads.json`, etc.).
- `assets/` - Icons and injected CSS styles.

## 🤝 Contributing

Contributions are welcome! If you find a bug or want to suggest a feature:

1. Fork the repository.
2. Create a new branch (`git checkout -b feature/amazing-feature`).
3. Commit your changes (`git commit -m 'Add some amazing feature'`).
4. Push to the branch (`git push origin feature/amazing-feature`).
5. Open a Pull Request.

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

**Note:** This extension is for educational and personal use.
