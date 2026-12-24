// Isolated dev-only Telegram transport shared across clean browser profiles.
export async function fixture(page, rows, data) {
  await page.context().routeWebSocket(/^wss:/, (ws) => ws.close());
  await page.route("**/_next/static/**/*.js*", async (route) => {
    const response = await route.fetch();
    let body = await response.text();
    if (body.includes("vaultwoven-tg"))
      body = body.replace(
        "function connect() {",
        "function connect() {return window.testChannel;",
      );
    await route.fulfill({ response, body });
  });
  await page.exposeFunction("historyRows", () => [...rows.values()].reverse());
  await page.exposeFunction("payload", (id) => Array.from(data.get(id)));
  await page.exposeFunction("upload", (row, bytes) => {
    row.remote = rows.size + 1;
    rows.set(row.id, row);
    data.set(row.id, Buffer.from(bytes));
    return row;
  });
  await page.addInitScript(() => {
    localStorage.telegramPreferred = "yes";
    sessionStorage.channelKey = "tg:-123";
    const chat = {
      id: -123,
      type: "chat",
      title: "VaultWoven \u2022 Private photos",
      chatType: "channel",
      isCreator: true,
      membersCount: 1,
      bio: "VaultWoven / v1 / owner 1",
    };
    function message(row) {
      return {
        id: row.remote,
        media: { fileId: row.id, type: "document" },
        text: "VW1 " + JSON.stringify({ ...row, source: chat.id, v: 1 }),
        sender: chat,
        chat,
      };
    }
    let messages = new Map();
    window.testChannel = {
      getMe: async () => ({ id: 1, displayName: "Demo" }),
      iterDialogs: async function* () {
        yield { peer: chat };
      },
      getFullChat: async () => chat,
      iterHistory: async function* () {
        let i = 0;
        for (const row of await window.historyRows()) {
          row.remote ??= 100000 + ++i;
          const m = message(row);
          messages.set(m.id, m);
          yield m;
        }
      },
      getMessages: async (_, ids) => [ids].flat().map((id) => messages.get(id)),
      downloadAsBuffer: async (m) =>
        new Uint8Array(await window.payload(m.fileId)),
      sendMedia: async (_, m) => {
        const item = message(
          await window.upload(
            JSON.parse(m.caption.text.slice(4)),
            Array.from(new Uint8Array(await m.file.arrayBuffer())),
          ),
        );
        messages.set(item.id, item);
        return item;
      },
    };
  });
}
