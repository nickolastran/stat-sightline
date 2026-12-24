import { seasonOf, todayPT } from "@/lib/mlb";
import { gameLines, streak } from "@/lib/rolling";
import { getSeasonPAs } from "@/lib/statcast";

/* Whether a player is running hot or cold, for the badge beside the name. Its
   own request for the reason the spray chart is: it waits on Savant. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0)
    return Response.json({ error: true }, { status: 400 });
  const role =
    new URL(req.url).searchParams.get("role") === "pitcher" ? "pitcher" : "batter";
  const today = todayPT();
  try {
    const pas = await getSeasonPAs(id, seasonOf(today), role);
    return Response.json(
      { streak: streak(gameLines(pas, role), role, today) },
      { headers: { "Cache-Control": "public, s-maxage=3600" } },
    );
  } catch {
    return Response.json({ error: true }, { status: 502 });
  }
}
