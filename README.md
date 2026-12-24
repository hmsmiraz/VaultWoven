# VaultWoven

Back up files, photos and videos directly from your browser to a private channel in your own Telegram account. VaultWoven rebuilds the library from channel history. No separate account, application database or file relay is required.

[Open VaultWoven](https://vaultwoven.vercel.app/) &middot; [Help](https://vaultwoven.vercel.app/help) &middot; [Privacy](https://vaultwoven.vercel.app/privacy) &middot; [Service status](https://vaultwoven.vercel.app/status)

> **Start with a small test file.** Private Telegram cloud channels are not end-to-end encrypted. Keep your originals until you have verified a download. Keep the tab open during uploads, imports and checks.

![Overview with four summary cards and an empty three-day gallery](SS/Recent-photos.png)

## Telegram thumbnails

New single-file photo and video backups have no caption. Telegram displays the original file with its filename, size and a thumbnail where supported. VaultWoven creates a second owner-only Telegram channel named **VaultWoven Backup Index** for recovery details such as paths, dates and checksums. Keep both channels private and intact. Older posts still use their original captions. Update all clients before using the new format. Multipart backups and other document types still use recovery captions.

## Import Google and Apple Photos

Open **Settings** and choose a source. For Google Photos, use **Choose or add a Google account** to sign in through Google. Export only Google Photos with Takeout, or download individual photos and videos. Repeat for each account. **Save account shortcuts** stores email addresses on this device for the current Telegram channel. Select a shortcut before choosing downloaded files to group them in a separate account folder. Verify the email in Google before exporting. Shortcuts do not grant photo access or verify which account a file came from. Removing one leaves backups intact.

For Apple Photos, select originals or download an export from iCloud Photos. Choose files or ZIP archives, including sidecars where available. Each file can be up to 128 MiB. Review one batch at a time in **Transfers** on the web or **Backup** on Android or iOS. Check the Telegram destination and tap **Upload queue to Telegram**. Keep the app open until verification finishes. These imports are manual. Mobile automatic backup applies only to permitted device albums.

## iPhone and iPad

The [iOS project and setup guide](mobile/ios/README.md) cover Photos permissions, album backup, Telegram originals and export to Files. Keep the app open for uploads. Background refresh can remind you of new items. A signed device build requires Xcode and an Apple signing team.

## Android

The [Android app](mobile/README.md) runs on Android 10 or newer with an updated Android System WebView. It packages its own interface and uses the same private Telegram channel as the web app. Sign in, open **Backup**, grant access, select albums, review the network and battery options, and choose **Enable automatic backup**. Video backup is optional. Leave another copy until you have tested a restore.

## Your first backup

![VaultWoven Telegram sign-in with phone and QR options](SS/Sign-in.png)

1. Open the home page and choose **Phone number** or **QR code**. You can also use **Settings &rarr; Connect Telegram** in the workspace. Enter your number with its country code or scan from Telegram's device settings. Complete two-step authentication if prompted.
2. In Settings, approve **Find or create private channel**. Returning users with a verified connection go straight to Overview. Use **Settings &rarr; Telegram &rarr; Change account** to sign in with another account. VaultWoven looks for your existing private channel before creating one. Leave the channel private and keep its backup messages intact.
3. Open **Transfers**. Check the destination, then drop files into **Attach files** or choose **Browse files**. Review the filenames and sizes, then choose **Upload**. **Add folder** handles folders separately.
4. Wait for the queue to finish. If interrupted, reopen **Transfers** and review the pending jobs before retrying.
5. Open **Library**, find the file and choose **Download**. Check that the recovered file opens.

You can also start in **Settings &rarr; Attach files**. Select files and choose **Continue to Transfers**. Selection stays in the current tab until you upload, clear it or leave the session. Changing the backup destination clears the selection.

![Large drag-and-drop area in Settings with Browse files and Continue to Transfers](SS/Settings-drop.png)

## Menu guide

| Menu | What you can do |
| --- | --- |
| **Overview** | Check file count, photo count, logical size and stored content. See photos uploaded during the last 72 hours, newest first. |
| **Library** | Group by date or folder, search paths and tags, inspect versions, download, export a ZIP or restore to a folder. Date grouping uses capture time when available, followed by modification time and upload time. |
| **Photos** | Browse images and videos in a continuous grid. Use the filters for videos, favorites or recently viewed items. Open a preview or select photos for deletion. |
| **Transfers** | Upload individual files, batches and folders. Review imports, pause, resume, retry, adjust parallel jobs and view transfer history. |
| **Trash** | Review deleted items, restore selected files and manage retention. Expired entries require confirmation before permanent deletion. |
| **Settings** | Manage Telegram, Google Photos and Apple Photos, stage files, check backup health, manage reminders and export diagnostics. |

On desktop, use the fixed sidebar. On smaller screens, scroll the bottom menu horizontally. Use the theme button to switch between light and dark. For a hosted installation, open [the live app](https://vaultwoven.vercel.app/) and choose **Install** there. On localhost, **Install local copy** requires the local server to keep running. Offline mode provides guidance. Transfers require connectivity.

### Import photos and videos

- **Google Photos** &mdash; In Settings, select a [Google Takeout](https://takeout.google.com/) ZIP or folder. Include JSON sidecars for available metadata. Direct Google Photos selection appears only on approved, configured deployments.
- **Apple Photos** &mdash; In Settings, select photos and videos, a ZIP export or an exported folder. For best quality, export unmodified originals with sidecars. VaultWoven does not need your Apple ID.
- **Review** &mdash; Follow the link to Transfers, review the selected files and destination, then start the import. Keep this tab open. Review skipped items and duplicates in the report.

Export imports support up to 128 MiB per file. Direct Google Picker selections are limited to 128 MiB in total. Use regular file transfers for larger originals. Imports copy selected media and leave source files in place. There is no continuous Google Photos or iCloud sync.

### Recovery, deletion and maintenance

- **Delete carefully** &mdash; Use **Move to trash** for recoverable removal. **Delete selected photos** permanently removes eligible originals and linked previews from Telegram after confirmation. It leaves your device and source accounts unchanged.
- **Weekly checks** &mdash; Open **Settings &rarr; Backup health &rarr; Check all backups**. The scan reads backups and can consume data. For repair, choose the exact original. The in-app reminder appears only in Settings. Device notifications are optional.

## How Telegram storage works

- **VaultWoven uploads** preserve original bytes as Telegram documents with thumbnails where supported. Files over 8 MiB and some files with long metadata use multiple messages. Keep the parts and index messages together. The Telegram Media tab may omit documents.
- **Direct Telegram posts** appear under Photos and in Library under Telegram. Post an image or video in the same channel and select **Rescan storage**. Returning to the tab after 15 seconds also triggers a refresh. Telegram may compress photos sent as media. The first complete read establishes a checksum on this device. Later reads compare against it.
- **Recovery** starts with the same Telegram account and channel. A new browser rebuilds the list, folders and backup revisions from Telegram. Device-only tags, favorites, file permissions, queued files, verification history and settings do not follow you. Clearing site data removes this local state. The browser uses IndexedDB for session and working data.
- **Privacy**. Hosting providers can receive normal web request data. No VaultWoven server stores Telegram sessions, file indexes or uploaded originals. Keep another independent copy. Losing the channel or account can mean losing the backups.
- **Upgrading**. This release removes local storage mode, encrypted backup tools and public sharing links. Export older local or encrypted content using the previous version before retiring it. Existing messages and local database volumes are not migrated or deleted. Retire any previous sharing service and its stored data separately.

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
