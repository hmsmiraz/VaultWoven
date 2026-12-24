export default function Privacy() {
  return (
    <main>
      <h1>Privacy and deletion</h1>
      <h2>Your Telegram channel</h2>
      <p>
        VaultWoven sends files, names, dates, paths, checksums and backup
        records directly from your device to your private Telegram channel.
        Telegram cloud channels are not end-to-end encrypted. VaultWoven has no
        server database of accounts or backups. The web host can receive
        ordinary request information such as IP addresses.
      </p>
      <h2>On this device</h2>
      <p>
        Your Telegram session, preferences, file history, checksums, selected
        folder permissions and unfinished uploads can persist in this browser.
        Imports from Google use a temporary browser token when enabled. Apple
        exports are selected on your device. VaultWoven does not continuously
        monitor your gallery.
      </p>
      <h2>Remove access or data</h2>
      <p>
        Disconnect in Settings. Revoke sessions under Telegram Devices if
        needed. Clear site data to remove local history and unfinished uploads.
        This does not delete channel messages. Trash hides files in VaultWoven.
        Permanent photo deletion removes selected Telegram messages after
        confirmation. Delete the channel in Telegram only if you intend to lose
        all backups.
      </p>
      <a href="/">VaultWoven</a> | <a href="/help">Help</a>
    </main>
  );
}
