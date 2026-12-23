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
        private Telegram channel. When you authorize an import, selected media
        travel through this browser to Telegram. Google authorization is held in
        memory. Apple selections use the native picker. ZIP archives are read in
        this browser and may include metadata sidecars. The browser keeps
        session information and transfer metadata in IndexedDB. Signing out does
        not delete backups or transfer history. Use a private browser profile
        and clear site data after revoking access on shared devices.
      </p>
      <a href="/">Library</a>
    </main>
  );
}
