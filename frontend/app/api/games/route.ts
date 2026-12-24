import { getSchedule, todayPT } from "@/lib/mlb";

/*
 * Same-origin proxy for the schedule so the client scoreboard bar can fetch
 * without hitting statsapi cross-origin. Reuses lib/mlb's server fetch, which
 * already caches (revalidate 60s).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("date");
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayPT();
  try {
    const games = await getSchedule(date);
    /* The rail re-asks every minute while games are on; half a minute at the
       edge lets every reader's tab share the one answer. */
    return Response.json(
      { date, games },
      { headers: { "Cache-Control": "public, s-maxage=30" } },
    );
  } catch {
    return Response.json({ date, games: [], error: true }, { status: 502 });
  }
}
