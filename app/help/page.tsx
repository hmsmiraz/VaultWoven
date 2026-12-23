export default function Help() {
  return (
    <main>
      <h1>Help</h1>
      <p>
        Choose a file or folder, check the destination and confirm backup.
        Download checks SHA-256 before saving. Keep the original.
      </p>
      <p>
        For Telegram, open Connections, connect and approve library setup. Never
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
      <a href="/">Library</a>
    </main>
  );
}
