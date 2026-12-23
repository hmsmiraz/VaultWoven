import { TelegramClient, InputMedia } from "@mtcute/web";
import type { Provider, Item } from "./storage";

let client: TelegramClient | undefined;
export function connect() {
  return (client ??= new TelegramClient({
    apiId: Number(sessionStorage.vwId || process.env.NEXT_PUBLIC_TG_ID),
    apiHash: sessionStorage.vwHash || process.env.NEXT_PUBLIC_TG_HASH!,
    storage: "vaultwoven-tg",
    logLevel: 0,
  }));
}

const title = "VaultWoven • Private photos";

export async function library(create: boolean): Promise<Provider> {
  const tg = connect();
  const user = await tg.getMe();
  const marker = "VaultWoven / v1 / owner " + user.id;
  const candidates = new Set<number>();
  for await (const dialog of tg.iterDialogs({ archived: "keep" })) {
    const p = dialog.peer;
    if (p.type === "chat" && p.title === title) candidates.add(p.id);
  }
  if (!candidates.size && create) {
    const chat = await tg.createChannel({
      title,
      description: marker,
    });
    candidates.add(chat.id);
  }
  if (candidates.size !== 1) throw Error("library");
  const [id] = candidates;
  async function validate() {
    const c = await tg.getFullChat(id);
    if (
      !c.isCreator ||
      c.chatType !== "channel" ||
      c.linkedChat != null ||
      c.title !== title ||
      c.bio !== marker ||
      c.username ||
      c.usernames?.some((u) => u.active) ||
      c.membersCount !== 1
    )
      throw Error("unsafe");
  }
  await validate();
  const source = id;
  const check = validate;
  return {
    key: "tg:" + id,
    async list() {
      await validate();
      const files: Item[] = [];
      for await (const m of tg.iterHistory(id)) {
        if (
          !m.text.startsWith("VW1 ") ||
          !m.media ||
          (m.sender.id !== id && m.sender.id !== user.id)
        )
          continue;
        try {
          const i = JSON.parse(m.text.slice(4));
          if (
            i.v === 1 &&
            i.source === source &&
            typeof i.name === "string" &&
            typeof i.mime === "string" &&
            typeof i.id === "string" &&
            Number.isSafeInteger(i.size) &&
            /^[a-f0-9]{64}$/.test(i.sha)
          )
            files.push({ ...i, remote: m.id });
        } catch {}
      }
      return files;
    },
    async save(file, i) {
      await check();
      i.source = source;
      const caption = "VW1 " + JSON.stringify(i);
      if (caption.length > 1000) throw Error("filename");
      const message = await tg.sendMedia(
        id,
        InputMedia.document(
          new File([file], file.name, { type: "application/octet-stream" }),
          { fileName: file.name, caption },
        ),
      );
      i.remote = message.id;
    },
    async read(i) {
      await check();
      const [m] = await tg.getMessages(id, i.remote!);
      if (!m?.media || !("fileId" in m.media)) throw Error("missing");
      return new Blob([Uint8Array.from(await tg.downloadAsBuffer(m.media))], {
        type: "application/octet-stream",
      });
    },
  };
}
