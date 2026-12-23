# VaultWoven acceptance notes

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

Run npm test and npm run build. With both local services running, run npm run test:browser using installed Chrome and Edge. The smoke test uploads the project icon into the local prototype. The other browser tests use intercepted provider responses. The library test uses an isolated browser filesystem and 10,000 synthetic rows. The engine suite tests interrupted uploads, content shared by three paths, versions, verified restore, corrupt chunks and last-valid-index fallback.

For live testing use a dedicated private test account. Back up three copies of one non-sensitive file in different folders and one file larger than 8 MiB. Pause after a part, reload, resume, change one copy and sync. Connect from a clean second profile. Check the three paths and version history. Restore to a new folder and compare SHA-256 against the source. Exercise rename, trash and restore on test data. Never remove channel parts to test corruption on a real library.
