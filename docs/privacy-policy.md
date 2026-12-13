# Spent It — Privacy Policy

*Effective Date: December 13, 2026*

Spent It is an independent third-party iPhone companion app for Monarch Money. Spent It is **not** affiliated with, endorsed by, or sponsored by Monarch Money.

## Data Storage & Security
- **No developer servers:** Spent It does not operate a backend server and never collects, receives, or stores your Monarch Money credentials, financial transactions, or purchase notes on developer-controlled servers.
- **Local storage:** Your purchase notes, local preferences, and custom category guide are stored locally on your iPhone (SQLite and the app's private App Group container for Siri/Widgets).
- **iOS Keychain:** Your Monarch Money session token and optional Gemini API key are stored locally in the encrypted iOS Keychain. Your Monarch password and MFA codes are never stored.

## Third-Party Services You Connect
- **Monarch Money:** When you sign in, Spent It communicates directly from your iPhone to Monarch Money's servers (`api.monarch.com`) to read your accounts, categories, tags, and transactions, and to write your purchase notes, categories, tags, and splits.
- **On-Device Apple Intelligence (Default):** On supported iPhones (iOS 26+), purchase notes are parsed entirely on-device using Apple Foundation Models—nothing leaves your device for AI parsing.
- **Optional User-Provided Gemini API Key:** If you choose to enter your own Google AI Studio Gemini API key in Settings, Spent It sends your spoken note text, your Monarch category names, and your Base Category Guide directly from your iPhone to Google's Gemini API (`generativelanguage.googleapis.com`) to parse purchase details. Subject to Google's Gemini API terms.

## Analytics, Ads & Tracking
- Spent It contains **no** advertisements, **no** third-party analytics SDKs, and **no** cross-app tracking.

## Deleting Your Data
- You can delete individual notes inside the app (which also reverts matched Monarch transactions) or sign out in Settings to clear your Monarch session token from Keychain.
- Uninstalling Spent It removes all locally stored notes, settings, and widget snapshots from your device.

## Contact
For privacy questions or support, visit the [Spent It Support page](https://jmcconne10.github.io/spent_it/support).
