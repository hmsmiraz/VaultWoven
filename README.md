# VaultWoven

Back up selected files and photos from your browser to a private Telegram channel. Browse your library, recover originals, or use the **Secure vault** for browser-side encryption. For local testing, run the included Python API and PostgreSQL database.

[Open VaultWoven](https://vaultwoven.vercel.app/) &middot; [Help](https://vaultwoven.vercel.app/help) &middot; [Privacy](https://vaultwoven.vercel.app/privacy) &middot; [Service status](https://vaultwoven.vercel.app/status)

> **Start with a small test file.** Ordinary backups have no vault encryption. Keep your originals until you have verified a download. Keep the tab open during uploads, imports and checks.

![Overview with four summary cards and an empty three-day gallery](SS/Recent-photos.png)

## Your first backup

1. Open **Settings &rarr; Connect Telegram**. Scan the QR code from Telegram's device settings or sign in by phone. Complete verification and two-step authentication if prompted.
2. Approve **Find or create private channel**. VaultWoven looks for your existing private channel before creating one. Leave the channel private and keep its backup messages intact.
3. Open **Transfers**. Check the destination, then drop files into **Attach files** or choose **Browse files**. Review the filenames and sizes, then choose **Upload**. **Add folder** handles folders separately.
4. Wait for the queue to finish. If interrupted, reopen **Transfers** and review the pending jobs before retrying.
5. Open **Library**, find the file and choose **Download**. Check that the recovered file opens. For an encrypted backup, follow the Secure vault guide below instead.

You can also start in **Settings &rarr; Attach files**. Select files and choose **Continue to Transfers**. Selection stays in the current tab until you upload, clear it or leave the session. Changing the backup destination clears the selection.

![Large drag-and-drop area in Settings with Browse files and Continue to Transfers](SS/Settings-drop.png)

## Menu guide

| Menu | What you can do |
| --- | --- |
| **Overview** | Check file count, photo count, logical size and stored content. See photos uploaded during the last 72 hours, newest first. |
| **Library** | Group by date or folder, search paths and tags, inspect versions, download, export a ZIP or restore to a folder. Date grouping uses capture time when available, followed by modification time and upload time. |
| **Photos** | Browse images in a continuous grid. Use the filters for videos, favorites or recently viewed items. Open a preview or select photos for deletion. |
| **Transfers** | Upload individual files, batches and folders. Review imports, pause, resume, retry, adjust parallel jobs and view transfer history. |
| **Secure vault** | Create or unlock an encrypted vault, verify backups, download a decrypted copy or export an encrypted ZIP. |
| **Shares** | Prepare ordinary files for device sharing, download or encrypted links when a relay is configured. |
| **Trash** | Review deleted items, restore selected files and manage retention. Expired entries require confirmation before permanent deletion. |
| **Settings** | Manage Telegram, Google Photos and Apple Photos, stage files, check backup health, manage reminders and export diagnostics. |

On desktop, use the fixed sidebar. On smaller screens, scroll the bottom menu horizontally. Use the theme button to switch between light and dark. For a hosted installation, open [the live app](https://vaultwoven.vercel.app/) and choose **Install** there. On localhost, **Install local copy** requires the local server to keep running. Offline mode provides guidance. Transfers require connectivity.

### Import photos and videos

- **Google Photos** &mdash; In Settings, select a [Google Takeout](https://takeout.google.com/) ZIP or folder. Include JSON sidecars for available metadata. Direct Google Photos selection appears only on approved, configured deployments.
- **Apple Photos** &mdash; In Settings, select photos and videos, a ZIP export or an exported folder. For best quality, export unmodified originals with sidecars. VaultWoven does not need your Apple ID.
- **Review** &mdash; Follow the link to Transfers, review the selected files and destination, then start the import. For encrypted imports, unlock the vault and accept the import in the new tab. Keep both tabs open. Review skipped items and duplicates in the report.

Export imports support up to 128 MiB per file. Direct Google Picker selections are limited to 128 MiB in total. Use regular file transfers for larger originals. Imports copy selected media and leave source files in place. There is no continuous Google Photos or iCloud sync.

### Recovery, deletion and maintenance

- **Secure vault** &mdash; Save the one-time recovery key offline, confirm it and set a unique passphrase. Add sensitive files inside the unlocked vault. Use **Verify backup** before restoring. A decrypted download is readable outside the vault. Use **Lock now** when finished. To recover on another device, reconnect the same Telegram account and use your recovery key. Losing both the passphrase and recovery key prevents recovery.
- **Delete carefully** &mdash; Use **Move to trash** for recoverable removal. **Delete selected photos** permanently removes eligible originals and linked previews from Telegram after confirmation. It leaves your device and source accounts unchanged.
- **Weekly checks** &mdash; Open **Settings &rarr; Backup health &rarr; Check all backups**. The scan reads ordinary backups and can consume data. For repair, choose the exact original. Verify encrypted files inside the vault separately. The in-app reminder appears only in Settings. Device notifications are optional.
- **Shares** &mdash; Choose **Prepare files**, set the available expiry and download controls, and send any password separately. Keep your original browser profile to revoke links. Localhost links work on the same computer.

## Run locally

### Docker Compose

Install Node.js and Docker with Compose. Run from the repository root.

```sh
node scripts/docker-env.mjs
docker compose --env-file .env.docker up --build --wait
node scripts/docker-test.mjs
```

Open [localhost:3100](http://localhost:3100). Only the web port is published on loopback. The API and PostgreSQL run on the internal network. The database volume is separate from development storage. Keep the generated `.env.docker` password with the volume. Stop with `docker compose --env-file .env.docker down` to retain data. Changing public provider variables requires a rebuild.

### Development

Install Node.js and uv. Run `npm ci`, then start `npm run dev:backend` and `npm run dev` in separate terminals. Open [localhost:3000](http://localhost:3000). The development API listens on port 8100 and uses local PostgreSQL on port 55432. Keep `.local` and all environment files private.

## Repository layout

| Directory | Contents |
| --- | --- |
| `app/` | Next.js workspace, browser storage providers, secure vault and API routes |
| `backend/` | Python file API, dependency pins, local PostgreSQL launcher and API test |
| `tests/unit/` | TypeScript unit and integration checks |
| `tests/browser/` | Playwright browser workflows |
| `scripts/` | Docker setup and smoke checks, Next.js browser loader |
| `docs/` and `SS/` | Roadmap notes and screenshots |

Run commands from the repository root.

## Configure and deploy

Import the GitHub repository into Vercel using the root directory, Next.js and branch `main`. Keep the commands in `vercel.json`. The hosted app runs browser-to-Telegram transfers. The local Python API and local PostgreSQL stay on your machine.

| Variable | Use |
| --- | --- |
| `NEXT_PUBLIC_TG_ID`, `NEXT_PUBLIC_TG_HASH` | Telegram application values for Vercel and Docker builds. The development server reads `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` from `.env.local`. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Web OAuth client ID for Google Picker. Register the exact JavaScript origin of each deployment you use. |
| `NEXT_PUBLIC_GOOGLE_PICKER_APPROVED` | Keep `false` until the use case and OAuth scope are approved. Enable the Picker API before switching to `true`. |
| `VW_RELAY_DATABASE_URL`, `CRON_SECRET` | Server-only credentials for the optional PostgreSQL sharing relay and daily cleanup. Use separate preview storage. |
| `VW_BETA_INVITE_HASHES` | Optional private beta access control. See [Phase 7](docs/PHASES.md). |

All `NEXT_PUBLIC_` values ship to the browser. Never include an OAuth client secret, login code, session or database password in them. Leave `VW_CONTAINER` unset on Vercel. Redeploy after changing build variables. Check `/status` and `/api/health`. A disabled relay means hosted encrypted links are unavailable.

## Verify changes

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

With the development services and Chrome and Edge available, run `npm run test:launch`, `npm run test:browser`, `npm run test:vault` and `npm run test:shares` against disposable test storage. Simulated provider tests do not establish live provider approval. Safari testing and confirmation of the standalone Telegram backup use case remain open. See [project phases](docs/PHASES.md) for release checks.

<details>
<summary>Earlier interface screenshot</summary>

The original Overview included account connections. In the current interface, open Settings to manage them.

![Earlier VaultWoven Overview with the former Connections menu](SS/Overview.png)

</details>
