# VaultWoven

Run npm ci with Node installed. Install uv and run node server.mjs and npm run dev in separate terminals. Open http://localhost:3000/#Sources. The local Python/PostgreSQL prototype stores unencrypted test files in .local. Never publish this directory.

## Browser setup

1. Review https://core.telegram.org/api/terms and confirm your intended use. Under Connect Telegram, enter your registered application ID and hash from https://my.telegram.org/apps for the current browser tab. Sign in, then approve finding or creating the private VaultWoven channel. Do not add members, link discussion groups or make it public.
2. For Google Photos enable Photos Picker API in Google Cloud, create a Web OAuth client and authorize the exact JavaScript origin http://localhost:3000. Enter its public client ID in Sources. Only approved test users can use an OAuth app in testing.
3. Opt into uploading the selected batch. Connect Google Photos, allow pop-ups, choose photos and press Done. For Apple Photos select images from the device or download originals from iCloud Photos first. Keep the tab open. The app skips non-images, empty files, duplicates within one import and images larger than 10 MiB. A canceled or interrupted upload may have completed. Check the channel before repeating.
4. Sign out in Sources. Revoke Telegram access under Devices. Clear site data to remove local metadata. Never use a shared profile.

For managed builds the operator can supply NEXT_PUBLIC_TG_ENABLED=true, NEXT_PUBLIC_TG_ID, NEXT_PUBLIC_TG_HASH and NEXT_PUBLIC_GOOGLE_CLIENT_ID. Public variables ship in the browser bundle. Do not deploy private secrets. Telegram uses @mtcute/web (MIT).

## Verification

Run npx next build. With both servers running, node smoke.mjs checks Chrome and Edge controls and local restore using a copy of the icon. Live provider tests require registered apps and consenting test accounts. Verify Google media CORS, authorization, QR, 2FA, duplicate channel handling, sign-out, new-device recovery, and iOS Safari before release. Concurrent channel creation across devices is not atomic. This prototype does not provide unattended library synchronization.
