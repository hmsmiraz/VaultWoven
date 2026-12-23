export default function Privacy() {
  return (
    <main>
      <h1>Privacy</h1>
      <p>
        Local mode puts unencrypted originals in a PostgreSQL database on this
        computer. Anyone with local access to the development API can read them.
      </p>
      <p>
        When enabled, Telegram mode sends originals and metadata directly to a
        private Telegram channel. When you authorize an import, selected images
        travel through this browser to Telegram. Google authorization is held in
        memory. The Google client ID stays in local storage and manually entered
        Telegram app credentials stay in session storage. Apple selections use
        the device file picker. The browser keeps session information and
        transfer metadata in IndexedDB. Signing out does not delete backups or
        transfer history. Use a private browser profile and clear site data
        after revoking access on shared devices.
      </p>
      <a href="/">Library</a>
    </main>
  );
}
