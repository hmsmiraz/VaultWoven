# VaultWoven acceptance notes

## Phase 8 - Android gallery backup

The Capacitor app packages a compact React interface and shares the Telegram storage and verification code with the web app. The Kotlin plugin uses MediaStore for authorized albums and WorkManager for scheduled checks, retry and notification updates. The Android build workflow produces a debug APK. The [Android guide](../mobile/README.md) covers configuration, limitations and device acceptance. App-level vault encryption remains retired by design.

The initial APK reached the sign-in screen in an Android 37 emulator. Isolated tests cover the packaged assets, simulated account and album approval, upload checkpoints and duplicate reuse. A real Telegram round trip, locked-screen behavior, reboot, battery restrictions and permissions on a physical device remain open.

## Phase 7.5 - Telegram-only web application

The current web client uses Telegram for all backup content and channel history for recovery. The local file API, database services, encrypted vault and link relay have been retired. Browser storage holds the Telegram session, pending transfers, checksums, cached manifests and device preferences. The web app reads direct channel photos and videos on rescan. Android gallery permissions and background transfers belong to a future release.

For live acceptance, upload a disposable file, post a photo and video from Telegram, rescan, then sign in from a clean profile and restore the file. Check selective photo deletion with disposable media. Provider confirmation and Safari remain open. See the [current guide](../README.md) for deployment and upgrade instructions.

## Historical milestones

The following notes describe earlier releases. Superseded services and commands are recorded only for historical context.

## Phase 0

The owner supplied independent Telegram app credentials and reported successful private channel creation, single-message upload, download, checksum verification, deletion and persistence after refresh. These observations cover the single-file flow. The current multi-part and metadata flows still need a live Telegram round trip. This project uses an owner-only channel, as requested, instead of the earlier forum design. There is no bot relay.

The [Telegram API terms](https://core.telegram.org/api/terms) address third-party messaging clients, independent app registration, branding and user consent. The [privacy policy](https://telegram.org/privacy) describes Telegram cloud storage. Neither establishes explicit approval for this standalone backup product. Provider confirmation remains open by owner decision. Do not represent it as approved. Check [file limits](https://core.telegram.org/api/files) before any expanded rollout. The 8 MiB storage block is an application checkpoint size. MTProto handles its own transport parts. Do not use this project to evade service limits.

Chrome and Edge are the present browser targets. iOS Safari picker, authentication, CORS, storage persistence and recovery checks are future scope. Browser tests simulate Telegram and Google in isolated profiles. They cannot establish live provider behavior, OAuth configuration, long-term retention or policy eligibility.

The lockfile records dependency licenses. Direct client dependencies include MTcute, React, Next.js, idb, qrcode, exifr, @noble/hashes and zip.js. The lockfile review found MIT for MTcute, React, Next.js, exifr, qrcode and noble hashes, ISC for idb, BSD-3-Clause for zip.js and Apache-2.0 for TypeScript. Keep their notices with distributions. Browser identity scripts and provider logos are subject to their owners’ terms. This is an independent product. No Google client secret or Telegram test number is required in the client. The Telegram application ID and hash must be available to a browser MTProto client and cannot be kept confidential there. Keep test credentials out of public deployments.

## Phase 2

Choose the intended destination before selecting a folder. The local prototype shares its database across browsers on the machine. Telegram files travel from the browser directly to the selected channel. IndexedDB separates job records, checks, folders, metadata and cached deltas by storage destination. Browsers may evict local data.

Folder authorization permits foreground scanning on open and reconnect. Sync now prompts for lost read access. Manual input and drop stage file selections in IndexedDB subject to quota. Closing the tab suspends work. A saved folder or staged file can be resumed. A Google or Apple selection that has not yet been staged must be selected again.

Queue jobs hash in bounded blocks, reuse content by SHA-256, journal part IDs before sending, reconcile remote records and verify recovered bytes. A single writer lock serializes commits in one browser. Parallel jobs can prepare hashes. A large file needs all parts and a verified index record for reconstruction. Keep the backup documents and VaultWoven index messages intact. Unfinished parts may persist after cancellation. SHA-256 detects damage and does not authenticate a malicious source.

Metadata changes are immutable index deltas. Replaying an incomplete or conflicting delta leaves previous revisions available and shows a warning. Independent edits merge by ID. A full rescan bypasses the cache. No distributed lock exists between unrelated devices. Avoid simultaneous edits to the same path. Membership and ownership checks happen before operations and cannot prevent a concurrent external change.

## Phase 3

Library supports search, folders, sorting, versions, tags, favorites and selection. Photos groups by date. Private tags, favorites, recently viewed items and retention preferences stay in this browser. EXIF parsing is best effort. Related files are associated by path and matching stem. Native media support varies by browser. Oversized or unsupported previews fall back to download. Large video preview uses MediaSource when the browser and container can play the parts sequentially. The previewer does not implement arbitrary remote seeking. HTML is never rendered as an uploaded page.

Folder restore verifies each file before closing its output. Skip, rename and overwrite apply to files in the chosen destination. Use a separate empty restore directory. ZIP exports stream to the browser save picker when available. Browsers without streaming save use a bounded ZIP download fallback. Choose folder or ZIP restore for files above the direct-download limit. Automatic deletion is disabled. Trash retains data after the default 30-day window. Permanent Telegram deletion requires confirmation and is restricted to eligible, unshared photo originals. Keep independent copies of important files.

## Repeatable checks

Run npm test and npm run build. With both local services running, run npm run test:browser using installed Chrome and Edge. The smoke test uses isolated browser fixtures locally. In GitHub Actions it uploads the project icon to a disposable local database. The other browser tests use intercepted provider responses. The library test uses an isolated browser filesystem and 10,000 synthetic rows. The engine suite tests interrupted uploads, content shared by three paths, versions, verified restore, corrupt chunks and last-valid-index fallback.

For live testing use a dedicated private test account. Back up three copies of one non-sensitive file in different folders and one file larger than 8 MiB. Pause after a part, reload, resume, change one copy and sync. Connect from a clean second profile. Check the three paths and version history. Restore to a new folder and compare SHA-256 against the source. Exercise rename, trash and restore on test data. Never remove channel parts to test corruption on a real library.

## Phase 4 — Secure vault

Open Secure vault from the Library. Check the destination before creating a vault. Use the same Telegram account and private channel on another device, or the same PostgreSQL database in local mode. The ordinary Library, automatic imports, search, gallery and transfer journal remain separate and unencrypted. Existing backups are unchanged.

### Security review

- The browser generates a random 256-bit master key and a separate 256-bit recovery key. The user confirms the recovery key before creation. There is no server escrow. Losing both the passphrase and recovery key makes recovery impossible. Changing a passphrase rewraps the same master key. It cannot revoke a previously copied envelope or recovery key.
- Version 1 uses Web Crypto. PBKDF2-HMAC-SHA-256 uses a fresh 128-bit salt and a measured 400 ms target bounded between 600,000 and 3,000,000 rounds. HKDF-SHA-256 separates the manifest and each file part. AES-256-GCM uses random 96-bit IVs and 128-bit tags. Part authentication covers the version, vault, file, object, sequence, count and original size. Index authentication binds storage identity, revision and key wrappers.
- Only opaque documents leave the vault. Observers can see size, count, timing, channel, ciphertext hashes, random IDs and envelope parameters. Names, paths, types, timestamps and plaintext hashes are encrypted. No thumbnails are created. Decrypted metadata stays in memory. No Google sign-in script loads on the vault page. Names are rendered as text and unrecognized exports receive a .bin suffix. Treat downloads as untrusted. A compromised browser or malicious application update can access unlocked data. JavaScript cannot guarantee memory erasure.
- Lock now, five idle minutes and same-origin logout interrupt work. Keep the tab active during backups. An interrupted upload can leave unreferenced ciphertext. The encrypted index is required for recovery. Do not delete or edit vault messages. PostgreSQL compares the prior index hash under a row lock. Telegram checks before and after edits but has no distributed transaction. Use one writer at a time. A complete rollback to an earlier valid snapshot cannot be detected reliably on a fresh device.
- Verify backup reads the encrypted index and checks every referenced part, authentication tag, final byte count and SHA-256. Results describe the last check only. Cleanup is manual on all browsers. Keep originals when results are missing, stale or uncertain. Restore and compare against the current source before considering any removal. The app has no local cleanup operation.
- Decrypted exports require confirmation. Files above 128 MiB require a browser with streaming save. Encrypted ZIP exports up to 32 MiB use a fresh independent password and a generic entry name. Share the password separately. The vault key never goes into the ZIP.

### Verification

Run npm test, npm run build, npm run test:vault and node tests/browser/qr-test.mjs with the dev server running. With local PostgreSQL running, uv run backend/vault-api-test.py uses a temporary table. Checks cover multipart recovery, wrong credentials, missing and damaged parts, stale writes, envelope and IV checks, malicious filenames, manual and idle locks, separate ZIP credentials, Chrome to Edge recovery and simulated provider traffic. This is an internal implementation review. Independent security audit and live Telegram vault acceptance remain open.

For live acceptance, connect a private test channel. Open Secure vault, save the recovery key offline and add a non-sensitive photo plus a file larger than 4 MiB. Check Telegram for opaque .bin documents without source names or thumbnails. Run Verify backup. Lock and try a wrong passphrase. In a fresh profile reconnect the same channel and use the saved key to set a new passphrase. Export a decrypted copy and compare its SHA-256 to the original. Keep both originals throughout. Use only the automated fixtures for corruption tests.

The owner subsequently showed a live Telegram upload with opaque .bin documents and a verified backup in VaultWoven, and confirmed Lock now works. The download confirmation dialog alone does not establish byte-for-byte recovery on a fresh device.

## Phase 5 — Sharing, verification and maintenance

### Sharing

Shares prepares verified copies of selected ordinary files. The native share sheet requires browser support and a separate click. Direct downloads remain available if the relay is full or offline. Unsupported file types receive a .bin suffix on download. Preparation is limited to 100 files and 128 MiB total. Larger selections should use Library restore. Secure vault continues to use its own explicit encrypted ZIP exports.

Public links contain a random ID and a fragment. Each copy gets an independent 256-bit random secret. Web Crypto HKDF separates the AES-GCM content key and download credential. File names and sizes are included inside the encrypted payload. Optional passwords wrap the secret using PBKDF2-SHA-256 with 600,000 iterations, a fresh salt and AES-GCM. Use a long unique passphrase, sent separately. Anyone with a passwordless link can open it. Keep URLs out of logs and public posts. The recipient page uses no third-party scripts and sets no-referrer. No Telegram session is required.

The same-origin Next.js relay stores ciphertext, credential digests, size, ID, expiry, revocation and authorization counts in PostgreSQL. Download authorization is a single conditional update. Expiry is 1, 7 or 30 days. Limits apply to new authorizations, including interrupted downloads. Previously obtained copies cannot be recalled. Revoke clears the payload immediately. Expired payloads are inaccessible immediately and cleared on relay requests, by the running development timer, or by a configured daily production cron. Database backups may retain old records. The creator browser retains management credentials and labels in IndexedDB. Revoke before clearing browser data. Management is browser-specific.

The deployment has a 4 MiB encrypted payload cap, 64 MiB aggregate payload budget and at most 100 stored payloads. Global per-minute budgets allow 12 creates, 60 authorizations and 240 requests per other action. These limits are shared across users. Production requires a server-side VW_RELAY_DATABASE_URL with PostgreSQL table permissions and CRON_SECRET for the scheduled cleanup in vercel.json. Use a dedicated database role and transport encryption. No external relay has been provisioned. Production refuses new links without relay configuration. Localhost URLs only work on the same computer.

### Backup health

The foreground reminder becomes due after seven days. Settings starts an explicit full scan because this can download the entire ordinary library. Vault verification remains inside the locked vault workflow. Health compares the remote index and all referenced parts against checksums and a browser-local inventory. A missing standalone file cannot be inferred by a new browser without a prior inventory or surviving manifest. Keep a manifest export independently. Repair requires the exact original and checks its size, full digest and part digests before writing replacement objects. Verified repairs and checks retain the last 60 review records. Invalid or conflicting index metadata can require manual review.

Settings includes account controls, source status, usage, parallel jobs, ordinary upload pacing, retention reminders, privacy tools, manifest export and redacted diagnostics. English remains the only language. Device notifications require explicit permission. No background sync is implied. Supported installed browsers can receive shared files through a service worker. Unclaimed files expire from the worker inbox after one minute and may be lost on worker restart. Incoming files require confirmation before ordinary backup.

### Acceptance

Run npm test and npm run build. Start both development services and run npm run test:shares, npm run test:vault, node tests/browser/library-test.mjs and node tests/browser/qr-test.mjs. The share test uses synthetic source data and the local PostgreSQL relay. It cleans up its own test links. It covers wrong password, competing final authorizations, exact recipient bytes, expiry, revocation, payload purge, simulated quota exhaustion, direct download, the settings scan and incoming share confirmation. Engine fixtures exercise missing objects and reject an incorrect source before repair. Native OS share sheets, notification delivery, live Telegram repair and hosted cross-device links require environment-specific acceptance. Safari remains deferred.

## Phase 6 — Google and Apple Photos imports

Connections supports Google Takeout archives and folders, Apple photo and video selections, and iCloud or Photos exports including ZIPs. Selection performs inspection only. Review the destination account, total and paths before starting the upload. Choose ordinary storage for the Library and gallery or encrypted storage for Secure vault. The vault handoff checks the origin, opening window, request ID and account before passing one file at a time over a browser message channel. Unlock or create the vault and press Accept encrypted import. The vault passphrase stays in that tab. Keep both tabs open and active. Closing the vault, blocking popups or a five-minute timeout can interrupt imports. Recheck the destination before retrying.

Only the bytes supplied by the provider or file picker are backed up. No Apple account credentials are requested. No background synchronization or source deletion occurs. The import report lists duplicates, skipped paths, unpaired sidecars, failures and successful files. Ordinary storage can reuse content across album paths. Encrypted imports skip previously stored hashes. Interrupted work can be retried or the current item skipped. File and folder names are metadata in ordinary storage. Export files can include sensitive location data.

ZIP contents are inspected before transfer. Unsafe archives are rejected. Encrypted entries, symbolic links, unsupported names, hidden files and expansion ratios above 200 are excluded. Uncompressed lengths and CRCs are checked during streamed extraction. One file at a time is assembled for backup. Export limits are 128 MiB per item, 20,000 entries and 32 GiB of accepted data per selection. For larger videos use the regular multipart Library or vault. JSON matching reads up to 1 MiB per sidecar and 32 MiB total. Album folders are preserved. Matching uses names, relative paths and Takeout titles. Ambiguous sidecars are preserved separately. Capture dates use supplied Picker or Takeout timestamps, then available image EXIF in ordinary storage, then file timestamps. CSV, AAE and XMP are preserved as supplied. Capture fields are not parsed from all vendor formats.

### Provider review

[Google Photos API policy](https://developers.google.com/photos/support/api-policy) restricts eligible uses. Approval for this product and OAuth scope has not been established. Picker and its sign-in script stay off by default. Only after provider approval should the operator enable NEXT_PUBLIC_GOOGLE_PICKER_APPROVED and configure the public OAuth client ID. The direct flow requests only photospicker.mediaitems.readonly, stages up to 128 MiB of selected bytes in memory for size review, and closes its session on completion or cancellation. The queued connection can revoke authorization. Use Google account permissions for grants after the session ends.

[Google Data Portability overview](https://developers.google.com/data-portability/user-guide/overview) requires location and account eligibility checks, scoped consent and application verification. Under-18 accounts are excluded. Verify availability for the intended regions, Photos scope eligibility, privacy disclosures, downstream Telegram transfer permission and any required security review before implementing that separate export flow. It remains disabled. Use Takeout exports in the meantime.

### Acceptance

Run npm test, node tests/browser/qr-test.mjs and npm run build. The browser suite substitutes provider responses in isolated Chrome and Edge profiles. It covers the Shares and Settings key regression, cancellation, access expiry, permission and quota errors, Apple ZIP handling, retry, duplicate content, Takeout album and date metadata, and encrypted handoff. No live Google approval, real device Apple selection or iOS Safari result is inferred from simulations. Safari remains future scope by owner request.

## Phase 7 — Installable app, accessibility and launch checks

The app includes an installation manifest, 192 and 512 pixel PNG icons, an Apple touch icon and a browser-driven install prompt. The service worker uses an explicit list of static icons and one offline guidance page. It does not store application pages, authenticated requests, provider responses, relay downloads or file previews in Cache Storage. A network connection is required for account access and remote transfers. Reopen the same browser profile to resume eligible pending jobs. Paused jobs, expired source permission and file reselection may need action in Transfers. Keep the tab open during active work.

The desktop workspace has a left navigation rail and a keyboard-accessible detail drawer. Small screens use a horizontally scrollable bottom bar and a file action. English remains the interface language by owner choice. Automated checks include a Bengali filename, reduced motion, mobile width, keyboard dismissal, directory fallback, a simulated installation prompt, offline navigation, cache contents and interrupted verification on re-entry. Automated axe checks target applicable WCAG 2.2 A and AA rules. Manual screen reader testing and actual OS installation remain useful release checks. No formal conformance certification is claimed.

### Browser and service matrix

| Area | Evidence and remaining checks |
| --- | --- |
| Chrome and Edge desktop | Isolated provider, vault, folder, navigation and restore fixtures. Direct Picker use remains gated. |
| Chrome responsive mode | 360 and 1280 pixel checks, drawer, offline fallback, queue re-entry and automated accessibility scan. |
| Safari and iOS | Deferred by owner. Other browsers should use file selection when directory handles are unavailable. |
| Local health | /api/health reports app availability and relay configuration. /status probes the relay and lists limits and troubleshooting. No provider credentials are used for health probes. |
| Production | Hosted Vercel smoke testing deferred by owner. No hosted restore result, provider approval or native installation result is inferred from local tests. |

### Private beta and release workflow

Private beta is optional. To enable it, generate independent high-entropy invite codes such as 32 random bytes encoded as hex. Supply comma-separated SHA-256 hex digests of the exact code strings as server-only VW_BETA_INVITE_HASHES. Deliver each code privately. The proxy verifies the code on each protected request. Removing a digest and updating the running environment revokes it. The browser cookie is HTTP-only, same-site strict, secure under HTTPS and lasts eight hours. Never use a public environment variable for invites. Leave the variable unset for open access. Public recipients retain access to share status and download under the relay controls. This gate controls web access only. It cannot recall previously downloaded data or revoke Telegram sessions.

The Quality and release workflow runs on pull requests and pushes to main. It checks formatting, lint, strict types, units, dependencies, history for secrets, the production build, Playwright and accessibility. It uses synthetic credentials and a disposable local database. The container job builds Compose and checks backup and restore against disposable PostgreSQL. GitHub Actions runs checks only. Connect Vercel through Git after CI passes and isolate preview storage. Production testing remains pending.

Before public launch, confirm provider eligibility and deployment settings, check /status and the browser install flow on the intended HTTPS origin, and run a consented upload and restore of non-sensitive data in a clean profile. Compare original and downloaded SHA-256, confirm the locked vault and revoked share behavior, and verify the offline page. Do not attach identifying file names, content or credentials to reports. Device-local grouping and native bridges remain deferred.
