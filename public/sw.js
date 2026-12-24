const assets = [
  "/offline.html",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/apple-photos.png",
  "/google-photos.png",
  "/telegram.svg",
];
const shell = "vw-shell-v4";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shell);
      await cache.addAll(
        assets.map(
          (url) => new Request(url, { credentials: "omit", cache: "reload" }),
        ),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("vw-shell-") && name !== shell)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== location.origin ||
    req.headers.has("authorization")
  )
    return;
  if (assets.includes(url.pathname) && !url.search)
    event.respondWith(
      caches.open(shell).then(async (c) => (await c.match(req)) || fetch(req)),
    );
  else if (req.mode === "navigate" && !url.pathname.startsWith("/api/"))
    event.respondWith(
      fetch(req).catch(
        async () =>
          (await (await caches.open(shell)).match("/offline.html")) ||
          Response.error(),
      ),
    );
});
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
          new URL("/?inbox=" + token + "#Transfers", self.location.origin),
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
