import { seasonOf, todayPT } from "@/lib/mlb";
import { getMyPlayers, pickIds } from "@/lib/myPlayers";

/* The starred players' lines. The list lives in the reader's browser, so the
   page asks for it from there. */
export async function GET(req: Request) {
  const ids = pickIds(new URL(req.url).searchParams.get("ids"));
  try {
    return Response.json(await getMyPlayers(ids, seasonOf(todayPT())), {
      headers: { "Cache-Control": "public, s-maxage=300" },
    });
  } catch {
    return Response.json({ error: true }, { status: 502 });
  }
}
