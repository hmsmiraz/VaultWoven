export default function Help() {
  return (
    <main>
      <h1>Help</h1>
      <p>
        Use Install when offered or the browser install menu. Open the installed
        app online to reconnect. Offline mode shows guidance only. Uploads and
        folder checks need an open tab. After reopening, check Transfers for
        paused items or missing permissions.
      </p>
      <p>
        <a href="/status">Service status, quotas and browser support</a>
      </p>
      <p>
        Choose a file or folder, check the destination and confirm backup.
        Download checks SHA-256 before saving. Keep the original.
      </p>
      <p>
        For Telegram, open Settings, connect and approve library setup. Never
        share verification codes. If you lose access, use Telegram → Settings →
        Devices to terminate the session. On another device, sign in and find
        the same library.
      </p>
      <p>
        After an interruption, check Library before retrying. Pending means this
        browser has no confirmation.
      </p>
      <p>
        In Photos, open a thumbnail to view it. Telegram stores an original
        document with an attached thumbnail when supported. Large backups use
        ordered parts and an index. Keep these messages in the channel. For
        older pairs use Remove extra preview to keep the original only. If your
        browser cannot decode an image, download its original.
      </p>
      <p>
        Delete removes the chosen Telegram original and its linked preview
        permanently. Select up to 50 photos and confirm their names to delete
        several at once.
      </p>
      <h2>Import photos and videos</h2>
      <p>
        Open Settings and choose a Google Takeout ZIP or folder. For Apple,
        choose media, an iCloud ZIP or a folder exported from Photos. Include
        metadata files in the same selection. Review the size, names and
        Telegram account before starting.
      </p>
      <p>
        Open Transfers and choose Ordinary Library for gallery access or Secure
        vault for encryption. In the vault tab, unlock and choose Accept
        encrypted import. Keep both tabs open. Inspect the report for duplicates
        and skipped files. For exports above 128 MiB per file, use the regular
        Transfers page or vault file picker.
      </p>
      <h2>Secure vault</h2>
      <p>
        Check the storage destination first. Open Secure vault and save the
        recovery key offline. Enter it again and create a unique passphrase. Add
        files from inside the unlocked vault. Ordinary Library uploads stay
        unencrypted.
      </p>
      <p>
        On a new device, reconnect the same Telegram account. Use recovery key
        to set a new passphrase. A local vault requires access to the same local
        database. Losing both secrets makes recovery impossible. Keep the
        encrypted index and all parts.
      </p>
      <p>
        Use Verify backup before restoring. Keep originals whenever a check
        fails. Shared ZIPs require their own password, sent separately. Lock now
        ends the session. Five idle minutes also lock the vault and interrupt
        transfers.
      </p>
      <h2>Sharing and health</h2>
      <p>
        In Shares, select ordinary files and choose Prepare files. Share through
        your device, download a copy, or create an encrypted link. Send any
        password separately. Keep your original browser profile to revoke links.
        Localhost links work only on this computer.
      </p>
      <p>
        In Settings choose Check all backups. When prompted for a repair, select
        the exact original. VaultWoven checks the checksum before sending
        replacement parts. Run Verify backup inside Secure vault separately.
      </p>
      <a href="/">Library</a>
    </main>
  );
}
