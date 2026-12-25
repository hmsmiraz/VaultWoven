# VaultWoven for Android

For iPhone and iPad, see the [iOS setup guide](ios/README.md).

The Android app uses its own bundled interface. It needs no running PC, Vercel deployment, account database or media relay. The web and mobile clients read the same private Telegram channel. A phone sign-in creates its own Telegram session.

## Telegram thumbnails

New single-file photo and video backups have no caption. Telegram displays the original file with its filename, size and a thumbnail where supported. VaultWoven creates a second owner-only Telegram channel named **VaultWoven Backup Index** for recovery details such as paths, dates and checksums. Keep both channels private and intact. Older posts still use their original captions. Update all clients before using the new format. Multipart backups and other document types still use recovery captions.

## Import Google and Apple Photos

Open **Settings** and choose a source. For Google Photos, use **Choose or add a Google account** to sign in through Google. Export only Google Photos with Takeout, or download individual photos and videos. Repeat for each account. **Save account shortcuts** stores email addresses on this device for the current Telegram channel. Select a shortcut before choosing downloaded files to group them in a separate account folder. Verify the email in Google before exporting. Shortcuts do not grant photo access or verify which account a file came from. Removing one leaves backups intact.

For Apple Photos, select originals or download an export from iCloud Photos. Choose files or ZIP archives, including sidecars where available. Each file can be up to 128 MiB. Review one batch at a time in **Transfers** on the web or **Backup** on Android or iOS. Check the Telegram destination and tap **Upload queue to Telegram**. Keep the app open until verification finishes. Google selections and Takeout ZIPs start automatically in the mobile app. Keep the app open. Turn off **Settings > Wi-Fi only** to allow mobile data for imports and automatic backups. Mobile automatic backup applies only to permitted device albums.

## First backup

1. Install the debug APK on Android 10 or newer with an updated Android System WebView. Use a test account and a small disposable album first.
2. Sign in by phone or QR. Approve finding or creating your private channel. Use **Settings** to change accounts.
3. In **Backup**, choose photos and videos. Grant full access for future camera photos or limit access to specific items. Android can only supply media you have authorized.
4. Select **Camera**, another album or **All accessible albums**. Photo backup is the default. Enable videos if wanted. Wi-Fi only and low-battery protection start enabled.
5. Choose **Enable automatic backup** and optionally allow notifications. **Pause** stops scheduled work. Enable it again to resume from saved checkpoints. **Check now** requests a new scan subject to the same constraints.
6. Use **Photos** to browse thumbnails and **Files** to search paths. The download icon writes to Downloads. Use Select in either tab to delete Telegram backups permanently. The web app also provides trash, renaming and ZIP export.

## Behavior and limits

- WorkManager requests a scan immediately and schedules periodic checks at a 15-minute interval. Android can defer work for connectivity, power, Doze or vendor restrictions. Force stopping the app prevents work until it is reopened. No promise of instant or continuous sync.
- MediaStore supplies accessible local media. Cloud-only libraries, other Telegram channels, hidden items and deleted originals are outside the scanner. New or modified media are detected by URI, size and modification time. Deleting a remote backup does not reset completed device receipts.
- The app reads selected files in bounded chunks, checkpoints uploads, verifies restored bytes and reuses matching content. Telegram documents preserve originals. Large uploads can produce multiple messages. Keep index and part messages intact.
- Channel posts are Telegram cloud data without end-to-end encryption. The app stores Telegram session state in its private WebView profile. Android app backup is disabled. Device preferences, completed item identifiers and transfer checkpoints stay local. Disconnect before sharing your device. Clear app data to remove local state. Clearing local data does not revoke a Telegram authorization or erase the channel.
- Background transfers run the packaged Telegram client in the activity WebView when available or an isolated local WebView under WorkManager. The Android app uses the current channel key to prevent sending a job to a different account. A separate Telegram authorization is needed on each device.

## Build a debug APK

Use Node.js 24 or 26, JDK 21, Android platform 37.0 and Build Tools 37.0.0. Set JAVA_HOME and ANDROID_HOME. From the repo root put TELEGRAM_API_ID and TELEGRAM_API_HASH in the untracked .env.local or supply these as environment variables. The app registration values are extractable from the APK. Never supply a personal Telegram session, password or Google client secret.

```powershell
npm ci
npm ci --prefix mobile
npm run typecheck
npm --prefix mobile run build
npm --prefix mobile test
Set-Location mobile
node check-package.mjs
Set-Location android
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

Chrome is required for the two browser checks. Rebuild and sync the web bundle after client changes. Open `mobile/android` in Android Studio to run on a device. The APK is under `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. For GitHub Actions, set TELEGRAM_API_ID and TELEGRAM_API_HASH as repository secrets and run **VaultWoven Android**. Debug builds use development signing keys which can differ across machines. A public release needs a stable signing key, distribution review and provider approval.

## Physical-device acceptance

- Verify phone and QR sign-in, two-step authentication, private channel reuse and account switching.
- Deny access, then grant selected access. Confirm that excluded media never uploads. Repeat with Camera access, one photo and a short video.
- Confirm one backup for each original, then check again to verify duplicate handling. Compare a downloaded file with its original.
- Capture a new photo after locking and unlocking. Test scheduled recovery with the app closed, after a reboot, and after network loss during a large video.
- Check Wi-Fi, charging and battery constraints, pause, resume, notifications, permission revocation and disconnect.
- Reconnect the same account in a clean browser and verify the album and original bytes.
