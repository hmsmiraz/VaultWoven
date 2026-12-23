export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(
    {
      app: "online",
      relay:
        process.env.VW_RELAY_DATABASE_URL ||
        process.env.VW_CONTAINER === "1" ||
        process.env.NODE_ENV === "development"
          ? "configured"
          : "disabled",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
