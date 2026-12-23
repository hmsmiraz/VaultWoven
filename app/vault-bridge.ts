import { Notice } from "./google";
// Keep the vault passphrase and decrypted manifest off the provider page.
export function openVault(target: string, signal: AbortSignal) {
  const nonce = crypto.randomUUID();
  const tab = window.open("/vault?storage=telegram&import=" + nonce, "_blank");
  if (!tab) throw new Notice("Allow the secure vault tab to open and retry.");
  const channel = new MessageChannel();
  let waiting: ((value: string) => void) | undefined;
  function connect(event: MessageEvent) {
    if (
      event.origin !== location.origin ||
      event.source !== tab ||
      event.data?.nonce !== nonce ||
      event.data?.key !== target
    )
      return;
    window.removeEventListener("message", connect);
    tab!.postMessage({ nonce }, location.origin, [channel.port2]);
  }
  window.addEventListener("message", connect);
  channel.port1.onmessage = (e) => waiting?.(e.data);
  function wait() {
    return new Promise<string>((resolve, reject) => {
      const until = Date.now() + 300000;
      const timer = setInterval(() => {
        if (tab!.closed || signal.aborted || Date.now() > until)
          finish("stopped");
      }, 400);
      function finish(value: string) {
        clearInterval(timer);
        waiting = undefined;
        if (value === "stopped" || value === "error")
          reject(
            new Notice("Vault transfer interrupted. Lock the vault and retry."),
          );
        else resolve(value);
      }
      waiting = finish;
    });
  }
  return {
    ready: wait(),
    async send(file: File, path: string, captured?: number) {
      channel.port1.postMessage({ file, path, captured });
      return (await wait()) === "duplicate";
    },
    close() {
      window.removeEventListener("message", connect);
      channel.port1.postMessage("finish");
      channel.port1.close();
    },
  };
}
