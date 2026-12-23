# VaultWoven

Run npm ci with Node installed. Install uv and run node server.mjs and npm run dev in separate terminals. Open http://localhost:3000/#Sources. The local Python/PostgreSQL prototype stores unencrypted test files in .local. Never publish this directory.

See [phase status and recovery tests](PHASES.md). Use Library for file and folder backups, Transfers to manage jobs, Photos for the timeline and Trash for reversible removal. Use only non-sensitive test data until provider eligibility and live recovery are confirmed.

## Browser setup

1. Review https://core.telegram.org/api/terms and confirm your intended use. For local development the operator sets TELEGRAM_API_ID and TELEGRAM_API_HASH in .env.local using the registered application from https://my.telegram.org/apps. The browser MTProto client receives these values. Users open Connections and choose Connect Telegram. Sign in, then approve finding or creating the private VaultWoven channel. Do not add members, link discussion groups or make it public.
2. For Google Photos enable Photos Picker API in Google Cloud, create a Web OAuth client and authorize the exact JavaScript origin http://localhost:3000. Set NEXT_PUBLIC_GOOGLE_CLIENT_ID in .env.local before starting Next.js. Google Identity Services uses only the public web client ID. Only approved test users can use an OAuth app in testing.
3. Connect Google Photos, allow pop-ups, select photos or videos and press Done. Approve the Telegram destination and upload the queue before refreshing. Pre-approved selections upload automatically. Import Apple photos and videos directly or choose an exported ZIP. ZIP entries are read locally and may include sidecar metadata. Keep the tab open. The app skips unsupported formats, empty files, duplicates within a batch or the channel and files larger than 10 MiB. A canceled or interrupted upload may have completed. Check the channel before repeating.
4. Disconnect in Connections. Revoke Telegram access under Devices. Clear site data to remove local metadata. Never use a shared profile.

For Vercel Hobby, deploy the Next.js root without the local API. Register the deployed HTTPS origin in Google Cloud. Set NEXT_PUBLIC_TG_ID, NEXT_PUBLIC_TG_HASH and NEXT_PUBLIC_GOOGLE_CLIENT_ID. Public variables ship in the browser bundle. Do not deploy private secrets. Telegram uses @mtcute/web (MIT).

## Verification

Run npm test, npm run build and npm run test:browser. With both servers running, node smoke.mjs checks Chrome and Edge controls and local restore using a copy of the icon. Live provider tests require registered apps and consenting test accounts. Run node qr-test.mjs against the dev server for simulated integration tests. Verify Google media CORS, authorization, QR, 2FA, duplicate channel handling, sign-out, new-device recovery, and live multipart recovery before release. Safari is future scope. Concurrent channel creation across devices is not atomic. This prototype does not provide unattended library synchronization.
