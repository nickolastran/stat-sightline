"use client";

import Link from "@/components/ui/Link";
import { useFavoritePlayers } from "@/lib/useFavoritePlayers";

/* The league bar's way to the starred players. Nothing is drawn until there
   is one. */
export default function MyPlayersLink({ className }: { className: string }) {
  if (useFavoritePlayers().length === 0) return null;
  return (
    <Link href="/my-players" className={className}>
      MY PLAYERS
    </Link>
  );
}
