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
        Start the import in Transfers. Keep this tab open until verification
        finishes. For files over 128 MiB use regular file transfer.
      </p>
      <h2>Refresh and recovery</h2>
      <p>
        In Library or Photos choose Rescan storage after posting photos or
        videos directly to your private channel. VaultWoven checks file sizes on
        the first download of direct posts and remembers a checksum for
        comparison on this device. Telegram may compress native photos.
      </p>
      <p>
        Move to trash hides items in VaultWoven. Restore them in Trash. In
        Settings use Check all backups to review stored files. Always keep
        another independent copy.
      </p>
      <a href="/">VaultWoven</a> | <a href="/privacy">Privacy</a>
    </main>
  );
}
