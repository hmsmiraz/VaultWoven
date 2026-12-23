const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
export function pickerApproved() {
  return (
    !!clientId && process.env.NEXT_PUBLIC_GOOGLE_PICKER_APPROVED === "true"
  );
}
const scope =
  "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";
const api = "https://photospicker.googleapis.com/v1/";
export type Media = {
  filename: string;
  mimeType: string;
  baseUrl: string;
  captured?: number;
};
type ResponseToken = {
  access_token?: string;
  expires_in: number;
  error?: string;
  scope?: string;
};
type GoogleWindow = Window & {
  google?: {
    accounts: {
      oauth2: {
        revoke(
          token: string,
          callback: (r: { successful: boolean }) => void,
        ): void;
        initTokenClient(options: {
          client_id: string;
          scope: string;
          prompt: string;
          include_granted_scopes: boolean;
          callback: (result: ResponseToken) => void;
          error_callback: (error: { type: string }) => void;
        }): { requestAccessToken(): void };
      };
    };
  };
};
export class Notice extends Error {}
const expired =
  "Google access expired. Reconnect Google Photos and select the remaining items.";
export function authorize(signal: AbortSignal) {
  return new Promise<{ token: string; until: number }>((resolve, reject) => {
    const fail = (text: string) => reject(new Notice(text));
    if (!clientId || !pickerApproved())
      return fail(
        "Google Photos is unavailable on this site. Try again later.",
      );
    const gis = (window as GoogleWindow).google?.accounts.oauth2;
    if (!gis)
      return fail(
        "Google sign-in has not loaded. Check your connection and retry.",
      );
    const cancelled = "Google authorization cancelled.";
    signal.addEventListener("abort", () => fail(cancelled), { once: true });
    gis
      .initTokenClient({
        client_id: clientId,
        scope,
        prompt: "select_account",
        include_granted_scopes: false,
        callback: (r) => {
          if (signal.aborted) return;
          if (r.error === "access_denied") return fail(cancelled);
          if (
            !r.access_token ||
            !Number.isFinite(Number(r.expires_in)) ||
            r.error ||
            !r.scope?.split(" ").includes(scope)
          )
            return fail("Google Photos permission was not granted.");
          resolve({
            token: r.access_token,
            until: Date.now() + Number(r.expires_in) * 1000,
          });
        },
        error_callback: (e) =>
          fail(
            e.type === "popup_closed"
              ? cancelled
              : "Allow Google sign-in pop-ups and retry.",
          ),
      })
      .requestAccessToken();
  });
}
function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
  });
}
export async function pick(signal: AbortSignal, show: (url: string) => void) {
  const { token, until: expires } = await authorize(signal);
  let until = Math.min(expires, Date.now() + 59 * 60000);
  const headers = { Authorization: "Bearer " + token };
  async function request(url: string, signal: AbortSignal, method = "GET") {
    if (Date.now() >= until) throw new Notice(expired);
    const r = await fetch(url, {
      redirect: "error",
      headers:
        method === "POST"
          ? { ...headers, "Content-Type": "application/json" }
          : headers,
      method,
      signal,
      cache: "no-store",
      referrerPolicy: "no-referrer",
    });
    if (r.status === 401) throw new Notice(expired);
    if (r.status === 403)
      throw new Notice(
        "Google denied access. Sign in again with an allowed account.",
      );
    if (r.status === 429)
      throw new Notice("Google rate limit reached. Wait before retrying.");
    if (!r.ok)
      throw new Notice(
        "Google Photos request failed (" +
          r.status +
          "). Reconnect and try again.",
      );
    return r;
  }
  const session = await (
    await request(api + "sessions", signal, "POST")
  ).json();
  if (session.expireTime && Number.isFinite(Date.parse(session.expireTime)))
    until = Math.min(until, Date.parse(session.expireTime));
  const path = api + "sessions/" + encodeURIComponent(session.id);
  const close = () => {
    void fetch(path, { headers, method: "DELETE", keepalive: true }).catch(
      () => {},
    );
  };
  let popup: Window | null = null;
  try {
    const uri = new URL(session.pickerUri);
    if (uri.origin !== "https://photos.google.com")
      throw new Notice("Unexpected Google picker address.");
    uri.pathname = uri.pathname.replace(/\/$/, "") + "/autoclose";
    show(uri.href);
    popup = window.open(uri.href, "_blank", "popup,width=960,height=760");
    let state = session;
    const timeout =
      Date.now() + 1000 * (parseFloat(state.pollingConfig?.timeoutIn) || 600);
    while (!state.mediaItemsSet) {
      if (Date.now() >= until) throw new Notice(expired);
      if (Date.now() >= timeout)
        throw new Notice("Picker timed out. Connect again to select media.");
      await wait(
        Math.max(
          1000,
          1000 * (parseFloat(state.pollingConfig?.pollInterval) || 5),
        ),
        signal,
      );
      state = await (await request(path, signal)).json();
    }
    show("");
    const items: Media[] = [];
    let next = "";
    do {
      const q = new URLSearchParams({ sessionId: session.id });
      if (next) q.set("pageToken", next);
      const page = await (
        await request(api + "mediaItems?" + q, signal)
      ).json();
      for (const entry of page.mediaItems || []) {
        const m = entry.mediaFile;
        if (
          m &&
          typeof m.filename === "string" &&
          typeof m.baseUrl === "string" &&
          /^(image|video)\//.test(m.mimeType)
        )
          items.push({
            ...m,
            captured: Date.parse(entry.createTime) || undefined,
          });
      }
      next = page.nextPageToken;
    } while (next);
    if (!items.length) throw new Notice("No photos or videos selected.");
    return {
      items,
      close,
      until,
      revoke: () =>
        new Promise<void>((resolve, reject) => {
          const gis = (window as GoogleWindow).google?.accounts.oauth2;
          if (!gis) return reject(new Notice("Google sign-in unavailable."));
          gis.revoke(token, (r) =>
            r.successful
              ? resolve()
              : reject(
                  new Notice(
                    "Disconnect failed. Review Google account permissions.",
                  ),
                ),
          );
        }),
      async download(m: Media, signal: AbortSignal) {
        const url = new URL(
          m.baseUrl + (m.mimeType.startsWith("video/") ? "=dv" : "=d"),
        );
        if (
          url.protocol !== "https:" ||
          !url.hostname.endsWith(".googleusercontent.com")
        )
          throw new Notice("Unexpected Google media address.");
        const response = await request(url.href, signal);
        if (Number(response.headers.get("content-length")) > 134217728) {
          await response.body?.cancel();
          return;
        }
        const reader = response.body?.getReader();
        if (!reader) throw new Notice("Google did not return a media file.");
        const parts: BlobPart[] = [];
        let size = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 134217728) {
            await reader.cancel();
            return;
          }
          parts.push(value);
        }
        const blob = new Blob(parts);
        return new File([blob], m.filename, { type: m.mimeType });
      },
    };
  } catch (e) {
    popup?.close();
    close();
    throw e;
  }
}
