<div align="center">
  <img src="public/icon.svg" width="80" alt="">
  <h1>VaultWoven</h1>
  <p>Back up photos, videos and files to your own private Telegram channels.</p>
  <p>
    <a href="https://vaultwoven.vercel.app/"><strong>Open web app</strong></a> ·
    <a href="https://drive.google.com/drive/folders/1DGsyyk0jVgU5P8hsfC6WkOPRozgkFI_z?usp=sharing"><strong>Download Android APK</strong></a> ·
    <a href="#install-on-iphone-or-ipad-with-safari"><strong>Install on iPhone or iPad</strong></a>
  </p>
</div>

Bring phone albums, Google Photos exports, iCloud originals and documents together in one searchable library. Back up from your phone, then open [VaultWoven on the web](https://vaultwoven.vercel.app/) with the same Telegram account to browse, check and recover files on a bigger screen.

[Use cases](#when-to-use-vaultwoven) · [Install](#install) · [First backup](#your-first-backup) · [Automatic backup](#automatic-photo-backup) · [Photo imports](#import-google-and-apple-photos) · [Web guide](#web-workspace) · [Recover files](#recover-and-manage-files) · [Developer setup](#run-locally)

## What's new in 1.0.7

![VaultWoven Overview with storage cards, file upload and import shortcuts](SS/Overview.png)

- **Start from Overview.** Choose **Upload files** or **New folder**. A new folder appears in Library when you back up its first file. The import cards open the matching controls in Settings.
- **Find a backup quickly.** Press **Ctrl+K** or **Cmd+K** to search file and folder names. Select a result to download it. On desktop, the bell opens recent backup activity.
- **Browse recent photos.** Switch between the last 3, 7 or 30 days. Select **View all** to open Photos, or star a file to keep it in **Favorites** on this device.
- **Make room for your gallery.** Use the panel icon to hide or reopen the web sidebar. On Android and iOS, tap the menu icon to navigate or the VaultWoven logo to return home.

## When to use VaultWoven

| What you need | How VaultWoven helps |
| --- | --- |
| **Your Google storage is full** | Export older albums with [Google Takeout](https://takeout.google.com/), import the ZIP and test a download. Copying files leaves your Google storage usage unchanged. If you need space, manage the originals separately in Google Photos after verifying your copies. |
| **Your photos are spread across accounts** | Import each Google account into its own folder, then add Apple Photos exports and camera albums. Search across them in **Library** without switching accounts. |
| **You want a clearer view of your backups** | Open **Overview** on the web for file counts, storage totals and recent photos. Use **Transfers** to find interrupted uploads and **Settings → Backup health** to check saved files. |
| **You’re switching phones** | Sign in with the same Telegram account on the new device. Browse **Photos** or **Library** and download the originals you need. Choose albums again to start backing up the new phone. |
| **You need a whole album on your computer** | Filter the web **Library** by folder or date, then choose **Export filtered ZIP** or **Restore to folder**. |

> **Before you start**
>
> Private Telegram cloud channels are **not end-to-end encrypted**. Try one small, non-sensitive file first. Download it, check that it opens and keep an independent copy of anything important.

![VaultWoven web dashboard with file and photo counts, logical size, stored content and recent uploads](SS/Recent-photos.png)

## Install

| Platform | Get VaultWoven | How backup works |
| --- | --- | --- |
| Web | [Open VaultWoven](https://vaultwoven.vercel.app/) and choose **Install** in a supported browser | Select files or folders and keep the tab open during transfers. |
| Android 10+ | [Download the signed APK from Google Drive](https://drive.google.com/drive/folders/1DGsyyk0jVgU5P8hsfC6WkOPRozgkFI_z?usp=sharing) | Choose device albums for automatic backup. Android schedules background checks. |
| iPhone and iPad | [Add to Home Screen](#install-on-iphone-or-ipad-with-safari) | Use the web app for manual uploads and recovery without a Mac or App Store download. |
| Native iOS and iPadOS 16.4+ | [Build with Xcode](mobile/ios/README.md) | Choose permitted albums and keep the app open for uploads. Background refresh can remind you about new items. |

### Install the Android APK

1. Open the [Android downloads folder](https://drive.google.com/drive/folders/1DGsyyk0jVgU5P8hsfC6WkOPRozgkFI_z?usp=sharing), select the newest signed VaultWoven APK available and choose **Download**.
2. Open the downloaded APK from **Downloads**. If Android requests permission to install from this source, grant it only to a trusted browser or file manager and revoke it afterward.
3. Tap **Install** (or **Update** for an existing signed installation), open **VaultWoven** and sign in with Telegram. Choose **Backup** when you’re ready to grant photo access.

**Updating from a debug build?** Android may reject the release APK because it uses a different signing key. Before uninstalling, confirm you can sign back in and recover your backups. Uninstalling clears your local session, preferences and unfinished transfers.

<details>
<summary>Verify the Android 1.0.7 APK</summary>

This checksum applies only to the signed 1.0.7 build. The downloads folder may contain earlier versions. To check that your copy matches the release, run this command in PowerShell from your download folder and compare the SHA-256 value.

```powershell
Get-FileHash .\VaultWoven-1.0.7.apk -Algorithm SHA256
```

```text
40DCBB6E2CD7EE271EB7B1E8B9D98788D2853EFC444A38363528CA22555BA746
```

You can also [build a debug APK from source](mobile/README.md#build-a-debug-apk).

</details>

### Install on iPhone or iPad with Safari

1. Open [vaultwoven.vercel.app](https://vaultwoven.vercel.app/) in **Safari**.
2. Tap **Share**. Depending on your Safari layout, open the page menu first.
3. Choose **Add to Home Screen**. If it’s missing, scroll to **Edit Actions** and add it.
4. Turn on **Open as Web App** if shown, then tap **Add**.
5. Open **VaultWoven** from the Home Screen and sign in with Telegram.

Use **Transfers** to select files, or **Settings → Apple Photos** to import photos and videos. Keep the web app open during uploads. The Home Screen version can only access items you select. For automatic album scans, use the [native iOS setup guide](mobile/ios/README.md).

[Apple’s Safari instructions](https://support.apple.com/guide/iphone/iphea86e5236/ios)

## Your first backup

![Telegram sign-in with phone number and QR code options](SS/Sign-in.png)

1. **Sign in.** Enter your phone number with the country code, or choose **QR code** and scan it from Telegram's device settings. Complete two-step verification if prompted.
2. **Confirm the destination.** Choose **Find or create private channel**. VaultWoven looks for your existing owner-only channel. To switch accounts later, open **Settings → Telegram → Change account**.
3. **Send one test file.** On the web, open **Transfers**, select **Browse files** or drop a file into **Attach files**, then choose **Upload**. Use **Add folder** for a directory. In the native apps, use **Backup** for albums or **Settings** for a manual import.
4. **Verify recovery.** Wait for the transfer to finish. Open **Library**, download the original and compare it with your source.

## Automatic photo backup

<table>
  <tr>
    <th>Overview</th>
    <th>Backup progress</th>
    <th>Manage accounts and imports</th>
  </tr>
  <tr>
    <td align="center"><img src="SS/Mobile-overview.png" width="310" alt="Mobile Overview with upload and folder actions"></td>
    <td align="center"><img src="SS/Mobile-backup.png" width="310" alt="Android Backup with scheduled progress and pause controls"></td>
    <td align="center"><img src="SS/Mobile-settings.png" width="310" alt="Mobile Settings with Telegram and Google Photos controls"></td>
  </tr>
</table>

*Android interface shown with a test account and sample album.*

1. Open **Backup → Choose photos and videos**. Grant full access or select specific items. Limited access excludes future photos outside your selection.
2. Select **Camera**, another available album or **All accessible albums**. Choose **Include videos** if needed.
3. Review **Settings > Wi-Fi only**. In **Backup**, check **Only while charging** and **Pause on low battery**. Choose **Enable automatic backup**.
4. Use **Check now** to request a scan. Use **Pause** to stop future work. Re-enable backup to resume. Review progress in **Backup** and check uploaded items in **Photos**.

Android may delay work while the phone is idle or offline. On iOS, reopen VaultWoven to continue transfers. Cloud-only originals may need to download first. The iOS scanner currently copies the still image from a Live Photo.

## Import Google and Apple Photos

On Android and native iOS, selecting Google media or a Takeout ZIP in **Settings** automatically starts an import in **Backup**. Turn off **Settings > Wi-Fi only** to allow mobile data. Keep the app open. For Apple imports on mobile and all web imports, review the destination in **Backup** or **Transfers**, then select **Upload queue to Telegram**. Review the report for duplicates and skipped files.

| Source | What to select |
| --- | --- |
| Google Photos | Select **Choose or add a Google account**. Download selected files or export Google Photos with [Google Takeout](https://takeout.google.com/). Import the ZIP, or an extracted folder on the web. Keep JSON sidecar files for available dates and metadata. |
| Apple Photos | Choose **Import from Apple Photos**. Select photos, videos or an export ZIP. On the web you can also choose an exported folder. For original quality, export unmodified originals from [iCloud Photos](https://www.icloud.com/photos/) with sidecars when available. |

**Multiple Google accounts.** Use **Save account shortcuts** to save an email on this device for the current Telegram channel. Select a shortcut before importing to group the files in a separate account folder. Confirm the active Google account before exporting. Shortcuts do not grant access to a library. Removing one leaves uploaded files intact.

Exports support up to **128 MiB per file**. Direct Google Photos Picker access appears only on approved, configured web deployments and is limited to 128 MiB per selection. Use regular web transfers for larger files. Imports copy selected media without deleting the source. They do not continuously sync Google Photos or iCloud.

## Web workspace

Use the web app to see the whole library at once. **Logical size** counts the files in your library, while **Stored content** counts shared content once. If two files reuse the same stored data, these totals can differ.

| Menu | What you can do |
| --- | --- |
| **Overview** | Check file and photo counts, logical size, stored content and recent uploads. Click a size card to see how it is calculated. |
| **Library** | Group by folder or date, search paths and tags, compare versions, download originals and restore folders. |
| **Photos** | Browse thumbnails, preview photos and videos, filter favorites and select items. |
| **Favorites** | Revisit starred items saved in this browser or app. |
| **Transfers** | Upload batches and folders, review imports, pause or retry jobs and inspect transfer history. |
| **Trash** | Restore items moved to trash and review retention before permanent removal. |
| **Settings** | Change accounts, import photos, stage files, check backup health and manage reminders. |

### Library and Photos

Use **Add files** in Library or **Add photos** in Photos. Open **Filters** to narrow the results, then use **Select** to choose individual items or **Select page** for the current page. Review the count before confirming deletion.

| Library with filters open | Photos in grid view |
| --- | --- |
| ![Library toolbar, filters and date grouping](SS/Library.png) | ![Photos toolbar and previews](SS/Photos.png) |

### Settings

Find **Privacy**, **Help** and **Service status** in the Settings footer. You can also stage files under **Settings → Attach files**. Choose **Continue to Transfers** to review them before uploading. Switching destinations clears that selection.

![Settings drop area with Browse files and Continue to Transfers](SS/Settings-drop.png)

## Recover and manage files

- **On another device**, sign in with the same Telegram account. Use **Rescan storage** on the web if recent items are missing. To recover several files, filter **Library** and choose **Export filtered ZIP** or **Restore to folder**.
- **On mobile**, tap the download icon to save to Android Downloads or choose a location in iOS Files. Tap **Select** in Photos or Library. Choose **Cancel** to exit without deleting.
- **For recoverable removal**, use **Move to trash** on the web. **Delete** on mobile and **Delete selected photos** on the web permanently remove eligible Telegram backups after confirmation. Device originals stay in place.
- **To check integrity**, open **Settings → Backup health → Check all backups** on the web. This reads backup data and can use substantial bandwidth. Repair requires the exact original file.

## How Telegram storage works

Keep both channels private and intact.

| Channel | Contents |
| --- | --- |
| **VaultWoven • Private photos** | Original files, parts of larger backups and older recovery captions. New single-file photo and video backups have no caption. Telegram may show a filename, size and thumbnail under Files. |
| **VaultWoven Backup Index** | Recovery details for caption-free media, including paths, dates and checksums. Deleting this channel can prevent library reconstruction. |

Files over 8 MiB or with long metadata may use multiple messages. Images and videos posted directly to Telegram can also appear in VaultWoven. Telegram may compress media posted as photos.

VaultWoven keeps sessions, preferences, transfer checkpoints and other working data on the device. A new device rebuilds the library from Telegram. Local favorites, tags, file permissions and unfinished jobs do not follow you. Hosting providers may receive ordinary web request data.

**Upgrading from older versions.** Export legacy local or encrypted content with the previous version first. The Telegram-only app does not migrate old databases, encrypted backups or public shares. Retire any older sharing service separately.

[Help](https://vaultwoven.vercel.app/help) · [Privacy](https://vaultwoven.vercel.app/privacy) · [Service status](https://vaultwoven.vercel.app/status)

## Run locally

Use Node.js 24 or 26 and npm. In an untracked .env.local set TELEGRAM_API_ID and TELEGRAM_API_HASH for development, then run

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No Python, database, bot or background service is required.

## Deploy

Import the repository root as Next.js on Vercel. Configure the build variables below and redeploy. No database integration or scheduled job is needed.

| Build variable | Purpose |
| --- | --- |
| NEXT_PUBLIC_TG_ID and NEXT_PUBLIC_TG_HASH | Telegram app registration for browser MTProto. Public build values are visible to clients. Never put a session or personal login code here. |
| NEXT_PUBLIC_GOOGLE_CLIENT_ID | Optional browser OAuth client ID. Register the exact HTTPS origin. Never include a client secret. |
| NEXT_PUBLIC_GOOGLE_PICKER_APPROVED | Defaults to false. Enable only after approval for this use case. |

For Docker put the same public build variables in an untracked .env.docker and run `docker compose --env-file .env.docker up --build -d`. Open [localhost:3100](http://localhost:3100). Compose runs a single Next.js container. Stop it with `docker compose --env-file .env.docker down`. Rebuild after changing public variables.

## Development checks

Run `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run build`. With the dev server running on port 3000, Chrome and Edge installed and test app values configured, run `npm run test:launch` and `npm run test:browser`. The tests simulate providers. Live provider approval, Safari and physical Android acceptance testing remain open. See [phase notes](docs/PHASES.md).

## License

VaultWoven is open source under the [MIT License](LICENSE). Keep the copyright and license notice when redistributing the code. Third-party libraries and provider trademarks remain subject to their own terms.
