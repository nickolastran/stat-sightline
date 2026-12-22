import { teamColor, teamLogo } from "@/lib/mlb";

/*
 * The strip that heads a player's or a club's page: the club's colour down the
 * left edge and its mark, oversized and faint, bleeding off the right. The
 * mark is decoration, so it takes no clicks, says nothing aloud, and is dropped
 * on a phone, where it would sit behind the name. A player
 * without a club gets the plain strip.
 */
export default function ClubBanner({
  teamId,
  children,
}: {
  teamId: number | null | undefined;
  children: React.ReactNode;
}) {
  return (
    <div
      className="relative flex min-h-28 items-center gap-4 overflow-hidden border border-l-4 border-line bg-surface px-4 py-3"
      style={teamId ? { borderLeftColor: teamColor(teamId) } : undefined}
    >
      {teamId && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={teamLogo(teamId)}
          alt=""
          width={256}
          height={256}
          className="pointer-events-none absolute top-1/2 right-4 hidden h-64 w-64 -translate-y-1/2 opacity-10 sm:block"
        />
      )}
      {children}
    </div>
  );
}
