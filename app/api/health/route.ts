export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(
    {
      app: "online",
      storage: "telegram",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
