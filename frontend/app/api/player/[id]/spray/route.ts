import { getPlayerSeasons } from "@/lib/mlb";
import { getHomePark, getSprayHits } from "@/lib/spray";

/*
 * A batter's career of hits and the park to draw them in, for the overview's
 * spray chart. Its own request because Savant takes seconds a career, which
 * the cached page can't wait on. `?team=` names the park.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = Number((await params).id);
  const team = Number(new URL(req.url).searchParams.get("team"));
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ error: true }, { status: 400 });
  try {
    const [hits, park] = await Promise.all([
      getPlayerSeasons(id).then((seasons) => getSprayHits(id, seasons)),
      Number.isInteger(team) && team > 0 ? getHomePark(team).catch(() => null) : null,
    ]);
    return Response.json(
      { hits, park },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  } catch {
    return Response.json({ error: true }, { status: 502 });
  }
}
