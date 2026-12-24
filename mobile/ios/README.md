# VaultWoven for iPhone and iPad

The iOS target uses the same bundled React interface, Telegram client, gallery, selection controls, account shortcuts, import queue and recovery index as Android. It requires iOS or iPadOS 16.4 or later. No VaultWoven server is required.

## Build on a Mac

1. Install Xcode with an iOS simulator runtime, Node.js 24 or 26 and npm.
2. For a real sign-in, set TELEGRAM_API_ID and TELEGRAM_API_HASH in the repository's ignored .env.local file. These application registration values can be extracted from a built app. Never bundle a personal session or OAuth client secret.
3. From the repository root run the following commands.

```sh
npm ci
npm ci --prefix mobile
npm --prefix mobile run build:ios
open mobile/ios/App/App.xcodeproj
```

4. Select the App scheme and an iPhone simulator. Run the app. For a physical device, choose a signing team under Signing & Capabilities, select the connected iPhone and run. If you change the bundle identifier for signing, keep the background task identifier in Info.plist and GalleryBackup.swift identical to each other.
5. Repeat the build command after changes to shared web assets. For TestFlight, archive the signed device target using Xcode and distribute it through App Store Connect.

The GitHub Actions iOS workflow builds for a simulator using test registration values and captures the launch screen. It cannot sign into a live Telegram account. The local test:ios script simulates the native bridge in Chromium. It does not compile Swift or run a simulator.

## Install without an App Store release

For your own iPhone, add your Apple Account in Xcode Settings under Accounts. Connect the phone to the Mac, trust it, enable Developer Mode under Settings > Privacy & Security and restart if asked. In the App target enable automatic signing, choose your Personal Team and use a unique bundle identifier. Select your phone as the destination and press Run. Free [Personal Team provisioning](https://developer.apple.com/help/account/basics/about-your-developer-account/) expires after seven days. Run the project again to reinstall with fresh provisioning.

For a group of testers, use [TestFlight](https://developer.apple.com/testflight/) with a paid Apple Developer Program membership. Upload the signed archive to App Store Connect and invite testers. External testing may require beta review. No public App Store listing is required.

## Test on a device

1. Sign in with Telegram. Keep both VaultWoven channels owner-only. Check that a returning session opens Photos.
2. Open Backup, grant limited Photos access and select an allowed test album or All accessible albums. Enable backup. Confirm that unselected items stay on the device. In limited mode, iOS may hide album information.
3. Try full access if desired. Capture a new test photo, return to the app and check that it uploads only once. Test the video switch, Wi-Fi, charging and low-battery limits. Pause, reopen and resume.
4. Compare a downloaded original using the Files picker. Check the thumbnail, filename and size for a small image in Telegram. Keep the Backup Index channel for recovery.
5. In Photos and Files try Select, Select all, Clear all and Cancel. Confirm deletion only on a disposable backup. This permanently removes the selected Telegram backup and leaves the device original intact.
6. In Settings try Google Takeout, multiple Google shortcuts and Apple Photos exports. Review each import in Backup.

## Background behavior

Keep VaultWoven open for Telegram transfers. The app observes permitted photo library changes and rescans on relaunch. iOS controls background refresh. When available, a refresh checks for pending photos and can send a reminder. It does not upload a library while the app is closed. Allow notifications and Background App Refresh for reminders.

The original photo or video is staged temporarily on the device. An iCloud-only item may first need to download from Apple. Keep enough free space for one original. Live Photos currently back up the still image only. Preferences, hashed completion records and the Telegram session remain on the device. Completed items are not automatically uploaded again after you delete the backup.
