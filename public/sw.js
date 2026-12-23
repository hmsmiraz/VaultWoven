self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
// Installed share target. The receiving page must explicitly confirm before uploading.
// A worker restart discards unclaimed files. Never write them into Cache Storage.
const inbox = new Map();
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname !== "/receive-files" ||
    event.request.method !== "POST"
  )
    return;
  event.respondWith(
    (async () => {
      const redirect = (token) =>
        Response.redirect(
          new URL("/?inbox=" + token + "#Library", self.location.origin),
          303,
        );
      if (
        event.request.mode !== "navigate" ||
        inbox.size >= 2 ||
        Number(event.request.headers.get("Content-Length")) > 135000000
      )
        return redirect("invalid");
      try {
        const files = (await event.request.formData()).getAll("files");
        if (
          !files.length ||
          files.length > 100 ||
          files.some((f) => !(f instanceof File)) ||
          files.reduce((sum, f) => sum + f.size, 0) > 134217728
        )
          return redirect("invalid");
        const token = crypto.randomUUID();
        inbox.set(token, { files, expires: Date.now() + 60000 });
        setTimeout(() => inbox.delete(token), 60000);
        return redirect(token);
      } catch {
        return redirect("invalid");
      }
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.action !== "claim-files" || !event.ports[0]) return;
  const value = inbox.get(event.data.token);
  inbox.delete(event.data.token);
  event.ports[0].postMessage(
    value && value.expires > Date.now() ? value.files : [],
  );
});
