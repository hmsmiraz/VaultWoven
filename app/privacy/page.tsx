export default function Privacy() {
  return (
    <main>
      <h1>Privacy</h1>
      <p>
        VaultWoven is an independent app. Telegram, Google and Apple do not
        sponsor it. Review the{" "}
        <a href="https://telegram.org/privacy">Telegram privacy policy</a>,{" "}
        <a href="https://developers.google.com/photos/support/api-policy">
          Google Photos policy
        </a>{" "}
        and{" "}
        <a href="https://www.apple.com/legal/privacy/">Apple privacy policy</a>{" "}
        before using these services.
      </p>
      <p>
        The ordinary Library in local mode puts unencrypted originals in a
        PostgreSQL database on this computer. Anyone with local access to the
        development API can read them.
      </p>
      <p>
        In the ordinary Library, Telegram mode sends originals and metadata
        directly to a private Telegram channel. When you authorize an import,
        selected media travel through this browser to Telegram. Google
        authorization is held in memory. Apple selections use the native picker.
        ZIP archives are read in this browser and may include metadata sidecars
        and location information. Ordinary imports stage unencrypted files
        locally while queued. Secure imports pass selected files in memory to
        the vault tab for encryption before upload. Clear the selection or close
        the tab to discard pending import previews. The browser keeps session
        information and transfer metadata in IndexedDB. Signing out does not
        delete backups or transfer history. Use a private browser profile and
        clear site data after revoking access on shared devices.
      </p>
      <p>
        Secure vault encrypts file contents, names, paths and the file list
        before upload. Storage can see object sizes, timing, random identifiers
        and wrapped keys. The vault generates no thumbnails. Recovery keys,
        decrypted exports and sharing passwords are your responsibility. Lock
        the vault before leaving your device.
      </p>
      <p>
        Creating a link sends a separately encrypted copy to the sharing relay.
        It stores ciphertext, access checks, size, expiry and download counts.
        Your browser stores the full link, label and revocation credential.
        Treat the entire URL as private. Revoking a link cannot remove copies
        already received. Weekly checks retain a local inventory and review
        history.
      </p>
      <h2>Remove your data</h2>
      <p>
        Revoke active links in Shares before clearing browser storage. Delete
        eligible photos from the Library and verify the result in Telegram.
        Trash retains backups until permanent deletion. Deleting your dedicated
        channel in Telegram removes access to its backups, including encrypted
        files. Restore and verify needed files first. Local database removal is
        a separate operator action.
      </p>
      <p>
        Disconnect Telegram and terminate sessions in Telegram Devices. Remove
        Google access in your Google account. Clear site data on each device to
        remove browser records, beta access, cached app assets and pending jobs.
        Remove exported files separately. Source photos stay untouched.
      </p>
      <p>
        Diagnostics are generated only when you choose Export diagnostics in
        Settings. Review them before sharing. No automatic crash upload is
        enabled.
      </p>
      <a href="/">Library</a>
    </main>
  );
}
