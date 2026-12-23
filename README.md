# VaultWoven

## Docker on localhost

With Docker Compose and Node.js installed, run these commands from the repository root.

```sh
node docker-env.mjs
docker compose --env-file .env.docker up --build --wait
node docker-test.mjs
```

Open http://localhost:3100. The first command generates a private database password once. Keep .env.docker with the persistent database volume. The API and PostgreSQL have no published ports. This database starts separately from the development database. Stop the stack with `docker compose --env-file .env.docker down` to retain data. Avoid the -v flag.

For provider connections add the public variables below to .env.docker and rebuild. Only enable NEXT_PUBLIC_GOOGLE_PICKER_APPROVED=true after approval. Set VW_WEB_PORT to change the default port and export the same value when running the smoke test. Run that test before enabling the optional beta gate.

## Vercel Hobby

After CI passes, import the GitHub repository in Vercel with main as production branch. Select the repository root and Next.js. Vercel builds the source directly. Leave VW_CONTAINER unset. The local Python API and PostgreSQL service stay in Compose. Telegram transfers run in the browser.

Configure the public provider variables below before deploying. Never include the Google client secret. For hosted share links configure VW_RELAY_DATABASE_URL for a separate PostgreSQL database and set CRON_SECRET for the scheduled cleanup. Keep both server-only and isolate preview data. Check /status and /api/health after deployment.

## Development

Run npm ci with Node installed. Install uv and run node server.mjs and npm run dev in separate terminals. Open http://localhost:3000/#Sources. The local Python/PostgreSQL prototype stores unencrypted test files in .local. Never publish this directory.

See [phase status and recovery tests](PHASES.md). Use Library for file and folder backups, Transfers to manage jobs, Photos for the timeline and Trash for reversible removal. Use only non-sensitive test data until provider eligibility and live recovery are confirmed.

## Browser setup

1. Review https://core.telegram.org/api/terms and confirm your intended use. For local development the operator sets TELEGRAM_API_ID and TELEGRAM_API_HASH in .env.local using the registered application from https://my.telegram.org/apps. The browser MTProto client receives these values. Users open Connections and choose Connect Telegram. Sign in, then approve finding or creating the private VaultWoven channel. Do not add members, link discussion groups or make it public.
2. Google Takeout works without Google API access. In Connections, select a Takeout ZIP or folder. For direct Google Photos Picker, the operator must first confirm the use case and OAuth scope have been approved. Only then enable the Picker API, register the exact JavaScript origin, set NEXT_PUBLIC_GOOGLE_CLIENT_ID and NEXT_PUBLIC_GOOGLE_PICKER_APPROVED=true, and rebuild. No OAuth client secret is used.
3. For Apple Photos, choose media, ZIP exports or an exported folder. Review the files and size, choose the ordinary Library or Secure vault and start the transfer. Encrypted imports require consent inside the vault tab. Keep both tabs open. Imports support 128 MiB per export file. Direct Picker selections are limited to 128 MiB in total. Check the import report before retrying.
4. Disconnect in Connections. Revoke Telegram access under Devices. Clear site data to remove local metadata. Never use a shared profile.

For Vercel Hobby, deploy the Next.js root without the local API. Register the deployed HTTPS origin in Google Cloud. Set NEXT_PUBLIC_TG_ID, NEXT_PUBLIC_TG_HASH and NEXT_PUBLIC_GOOGLE_CLIENT_ID. Public variables ship in the browser bundle. Do not deploy private secrets. Telegram uses @mtcute/web (MIT).

## Verification

Run npm test, npm run build and npm run test:browser. With both servers running, node smoke.mjs checks Chrome and Edge controls and local restore using a copy of the icon. Live provider tests require registered apps and consenting test accounts. Run node qr-test.mjs against the dev server for simulated integration tests. Verify Google media CORS, authorization, QR, 2FA, duplicate channel handling, sign-out, new-device recovery, and live multipart recovery before release. Safari is future scope. Concurrent channel creation across devices is not atomic. This prototype does not provide unattended library synchronization.

## Secure vault

Open [Secure vault](http://localhost:3000/vault) after selecting a destination in the Library. Add files inside the vault for browser-side encryption. Ordinary backups stay unencrypted. Keep the one-time recovery key offline. See [Phase 4](PHASES.md#phase-4--secure-vault) for recovery, verification, export limits and security considerations.

## Sharing and maintenance

Open [Shares](http://localhost:3000/#Shares) and prepare a small ordinary file. For a local test, create an encrypted link and open it in an InPrivate or Incognito window on the same computer. Manage expiry and download counts from the original browser. Review health and request repairs from [Settings](http://localhost:3000/#Settings). Run npm run test:shares with the local services running.

The encrypted relay uses the existing development PostgreSQL instance. A hosted deployment needs a server-only VW_RELAY_DATABASE_URL and CRON_SECRET for scheduled cleanup. See [Phase 5](PHASES.md#phase-5--sharing-verification-and-maintenance) for relay limits and acceptance notes.

## Install and release checks

Use the browser install menu or Install when offered. Open [Service status](http://localhost:3000/status) for capabilities, limits and recovery guidance. The offline page contains guidance only. Keep the app open during transfers.

Run npm run lint, npm run format:check, npm run typecheck, npm test and npm run build. With the local services running, use npm run test:launch, npm run test:browser, npm run test:vault and npm run test:shares. See [Phase 7](PHASES.md#phase-7--installable-app-accessibility-and-launch-checks) for private beta configuration, CI and deployment prerequisites.
