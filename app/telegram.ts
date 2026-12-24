import { TelegramClient, InputMedia } from "@mtcute/web";
import { type Provider, type Item } from "./storage";

let client: TelegramClient | undefined;
export function connect() {
  if (!process.env.NEXT_PUBLIC_TG_ID || !process.env.NEXT_PUBLIC_TG_HASH)
    throw Error("unavailable");
  return (client ??= new TelegramClient({
    apiId: Number(process.env.NEXT_PUBLIC_TG_ID),
    apiHash: process.env.NEXT_PUBLIC_TG_HASH!,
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
  const previewText = (item: Item) =>
    "VaultWoven · Photo #" +
    item.remote +
    " · " +
    item.name.replace(/[\r\n]+/g, " ").trim();
  async function thumbnail(original: File) {
    const bitmap = await createImageBitmap(original);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("preview"))),
        "image/jpeg",
        0.9,
      ),
    );
    return jpeg.size < 200000
      ? new File([jpeg], "thumb.jpg", { type: "image/jpeg" })
      : undefined;
  }
  function nativeItem(m: import("@mtcute/web").Message): Item | undefined {
    const media = m.media;
    if (
      !media ||
      (media.type !== "photo" &&
        media.type !== "video" &&
        media.type !== "document") ||
      m.text.startsWith("VW1 ") ||
      m.text.startsWith("VaultWoven · Photo #") ||
      (m.sender.id !== id && m.sender.id !== user.id) ||
      !media.fileSize
    )
      return;
    const mime =
      media.type === "photo" ? "image/jpeg" : media.mimeType.toLowerCase();
    if (!/^(image|video)\//.test(mime)) return;
    const native = media.uniqueFileId;
    const name =
      media.type === "photo"
        ? "Photo-" + m.id + ".jpg"
        : (
            media.fileName || "Media-" + m.id + "." + mime.split("/")[1]
          ).replace(/[\\/\p{Cc}]/gu, "_");
    return {
      id: "telegram-" + m.id + "-" + native,
      name,
      path: "Telegram/" + m.id + "/" + name,
      size: media.fileSize,
      mime,
      native,
      source: id,
      remote: m.id,
      created: m.date.getTime(),
      origin: "Telegram",
      sha: "tg:" + native,
    };
  }
  async function nativeMedia(i: Item) {
    await validate();
    const [m] = await tg.getMessages(id, i.remote!);
    if (
      !m ||
      m.chat.id !== id ||
      nativeItem(m)?.id !== i.id ||
      !m.media ||
      !("fileId" in m.media)
    )
      throw Error("Telegram media changed");
    return m.media;
  }
  return {
    key: "tg:" + id,
    accountName: user.displayName || user.username || "Telegram",
    async list() {
      await validate();
      const files: Item[] = [];
      const previews = new Map<string, number>();
      for await (const m of tg.iterHistory(id)) {
        const direct = nativeItem(m);
        if (direct) {
          files.push(direct);
          continue;
        }
        if (
          m.media?.type === "photo" &&
          m.text.startsWith("VaultWoven · Photo #") &&
          (m.sender.id === id || m.sender.id === user.id)
        )
          previews.set(m.text, m.id);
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
            (!i.kind || ["part", "commit", "purge"].includes(i.kind)) &&
            i.source === source &&
            typeof i.name === "string" &&
            typeof i.mime === "string" &&
            typeof i.id === "string" &&
            Number.isSafeInteger(i.size) &&
            /^[a-f0-9]{64}$/.test(i.sha)
          )
            files.push({
              ...i,
              native: undefined,
              created: i.created ?? m.date?.getTime(),
              remote: m.id,
            });
        } catch {}
      }
      for (const i of files) i.preview = previews.get(previewText(i));
      return files;
    },
    async save(file, i) {
      await check();
      i.source = source;
      const caption = "VW1 " + JSON.stringify(i);
      if (caption.length > 1000) throw Error("filename");
      const thumb = i.mime.startsWith("image/")
        ? await thumbnail(file).catch(() => undefined)
        : undefined;
      const message = await tg.sendMedia(
        id,
        InputMedia.document(
          new File([file], file.name, { type: "application/octet-stream" }),
          {
            fileName: file.name,
            thumb,
            caption: {
              text: caption,
              entities: [
                {
                  _: "messageEntitySpoiler",
                  offset: 0,
                  length: caption.length,
                },
              ],
            },
          },
        ),
      );
      i.remote = message.id;
    },
    async deletePhotos(items, previewOnly = false) {
      const ids = items.map((i) => i.remote!);
      if (
        !items.length ||
        items.length > 100 ||
        new Set(ids).size !== ids.length ||
        ids.some((n) => !Number.isSafeInteger(n) || n <= 0)
      )
        throw Error("selection");
      await validate();
      const messages = await tg.getMessages(id, ids);
      for (const i of items) {
        const m = messages.find((m) => m?.id === i.remote);
        if (
          i.native &&
          m &&
          m.chat.id === id &&
          nativeItem(m)?.id === i.id &&
          i.mime.startsWith("image/")
        )
          continue;
        if (
          !m?.media ||
          m.chat.id !== id ||
          !m.text.startsWith("VW1 ") ||
          (m.sender.id !== id && m.sender.id !== user.id)
        )
          throw Error("untrusted message");
        const original = JSON.parse(m.text.slice(4));
        if (
          original.kind ||
          original.v !== 1 ||
          original.source !== id ||
          original.id !== i.id ||
          original.sha !== i.sha ||
          original.name !== i.name ||
          original.mime !== i.mime ||
          !i.mime.startsWith("image/")
        )
          throw Error("changed");
      }
      const linked = items.filter((i) => i.preview);
      if (linked.length) {
        const posts = await tg.getMessages(
          id,
          linked.map((i) => i.preview!),
        );
        for (const i of linked) {
          const post = posts.find((p) => p?.id === i.preview);
          if (!post) continue;
          if (
            post.chat.id !== id ||
            post.media?.type !== "photo" ||
            post.text !== previewText(i) ||
            (post.sender.id !== id && post.sender.id !== user.id)
          )
            throw Error("changed preview");
          ids.push(post.id);
        }
      }
      await validate();
      const targets = previewOnly ? ids.slice(items.length) : ids;
      if (
        !targets.length ||
        (previewOnly && targets.some((n) => items.some((i) => i.remote === n)))
      )
        throw Error("missing preview");
      await tg.deleteMessagesById(id, targets);
    },
    async *stream(i) {
      yield* tg.downloadAsIterable(await nativeMedia(i));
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
