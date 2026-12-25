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
  async function validate(
    chatId = id,
    expectedTitle = title,
    expectedBio = marker,
  ) {
    const c = await tg.getFullChat(chatId);
    if (
      !c.isCreator ||
      c.chatType !== "channel" ||
      c.linkedChat != null ||
      c.title !== expectedTitle ||
      c.bio !== expectedBio ||
      c.username ||
      c.usernames?.some((u) => u.active) ||
      c.membersCount !== 1
    )
      throw Error("unsafe");
  }
  await validate();

  const indexTitle = "VaultWoven Backup Index";
  const indexBio = marker + " / media " + id;
  let indexId: number | undefined;
  async function indexChannel(write: boolean) {
    if (!indexId) {
      const matches = new Set<number>();
      for await (const { peer } of tg.iterDialogs({ archived: "keep" })) {
        if (peer.type === "chat" && peer.title === indexTitle)
          matches.add(peer.id);
      }
      if (matches.size > 1) throw Error("Ambiguous index");
      indexId = [...matches][0];
      if (!indexId && write)
        indexId = (
          await tg.createChannel({ title: indexTitle, description: indexBio })
        ).id;
    }
    if (indexId) await validate(indexId, indexTitle, indexBio);
    return indexId;
  }
  type RecordEntry = { post: number; unique: string; caption: string };
  const records = new Map<number, RecordEntry>();
  async function readIndex() {
    const channel = await indexChannel(false);
    if (!channel) return;
    const next = new Map<number, RecordEntry>();
    for await (const m of tg.iterHistory(channel)) {
      if (
        !m.text.startsWith("VWI1 ") ||
        (m.sender.id !== channel && m.sender.id !== user.id)
      )
        continue;
      const { remote, unique, caption } = JSON.parse(m.text.slice(5));
      if (
        !Number.isSafeInteger(remote) ||
        !unique ||
        typeof caption !== "string" ||
        !caption.startsWith("VW1 ") ||
        next.has(remote)
      )
        throw Error("Invalid index");
      next.set(remote, { post: m.id, unique, caption });
    }
    records.clear();
    for (const [key, value] of next) records.set(key, value);
  }
  function captionFor(m: import("@mtcute/web").Message) {
    const record = records.get(m.id);
    if (!record) return m.text;
    if (
      m.text ||
      !m.media ||
      !("uniqueFileId" in m.media) ||
      m.media.uniqueFileId !== record.unique
    )
      throw Error("Changed media");
    return record.caption;
  }
  // Reuse the locations from the validated channel listing instead of
  // requesting a fresh message for every visible thumbnail.
  let thumbnails = new Map<number, import("@mtcute/web").Thumbnail>();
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
    async thumbnail(item) {
      const ref = item.remote && thumbnails.get(item.remote);
      if (!ref) return;
      return new Blob([Uint8Array.from(await tg.downloadAsBuffer(ref))], {
        type: "image/jpeg",
      });
    },
    async list() {
      await validate();
      await readIndex();
      const files: Item[] = [];
      const available = new Map<number, import("@mtcute/web").Thumbnail>();
      const previews = new Map<string, number>();
      for await (const m of tg.iterHistory(id)) {
        const text = captionFor(m);
        const media = m.media;
        if (
          media &&
          (media.type === "photo" || media.type === "document") &&
          (m.sender.id === id || m.sender.id === user.id)
        ) {
          const thumb = media.thumbnails
            ?.filter(
              (t) =>
                !t.isVideo && t.width > 0 && t.width <= 800 && t.height <= 800,
            )
            .sort((a, b) => b.width - a.width)[0];
          if (thumb) available.set(m.id, thumb);
        }
        const direct = records.has(m.id) ? undefined : nativeItem(m);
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
          !text.startsWith("VW1 ") ||
          !m.media ||
          (m.sender.id !== id && m.sender.id !== user.id)
        )
          continue;
        try {
          const i = JSON.parse(text.slice(4));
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
      thumbnails = available;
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
      const clean = !i.kind && /^(image|video)\//.test(i.mime);
      const channel = clean ? await indexChannel(true) : undefined;
      if (channel) await check();
      const message = await tg.sendMedia(
        id,
        InputMedia.document(
          new File([file], file.name, { type: "application/octet-stream" }),
          {
            fileName: file.name,
            thumb,
            caption: clean
              ? undefined
              : {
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
      if (channel) {
        const media = message.media;
        if (!media || !("uniqueFileId" in media) || !media.uniqueFileId)
          throw Error("Missing media identity");
        const unique = media.uniqueFileId;
        const text =
          "VWI1 " + JSON.stringify({ remote: message.id, unique, caption });
        await validate(channel, indexTitle, indexBio);
        const receipt = await tg.sendText(channel, text, {
          disableWebPreview: true,
          silent: true,
        });
        records.set(message.id, { post: receipt.id, unique, caption });
      }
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
          nativeItem(m)?.mime === i.mime
        )
          continue;
        if (
          !m?.media ||
          m.chat.id !== id ||
          !captionFor(m).startsWith("VW1 ") ||
          (m.sender.id !== id && m.sender.id !== user.id)
        )
          throw Error("untrusted message");
        const original = JSON.parse(captionFor(m).slice(4));
        if (
          original.kind !== i.kind ||
          (original.kind && original.kind !== "part") ||
          original.v !== 1 ||
          original.source !== id ||
          original.id !== i.id ||
          original.sha !== i.sha ||
          original.name !== i.name ||
          original.mime !== i.mime ||
          original.size !== i.size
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
      if (!previewOnly && indexId) {
        const posts = items.flatMap((i) => records.get(i.remote!)?.post ?? []);
        if (posts.length) {
          await validate(indexId, indexTitle, indexBio);
          await tg.deleteMessagesById(indexId, posts);
        }
      }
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
