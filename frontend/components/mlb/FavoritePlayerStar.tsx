"use client";

import Star from "@/components/ui/Star";
import { MAX_PLAYERS } from "@/lib/myPlayers";
import { toggleFavoritePlayer, useFavoritePlayers } from "@/lib/useFavoritePlayers";

/* The player page's toggle for MY PLAYERS. Any number up to the page's limit,
   unlike the club's star. */
export default function FavoritePlayerStar({ id, name }: { id: number; name: string }) {
  const ids = useFavoritePlayers();
  const on = ids.includes(id);
  const full = !on && ids.length >= MAX_PLAYERS;
  return (
    <Star
      on={on}
      label={on ? `Remove ${name} from My Players` : `Add ${name} to My Players`}
      title={on ? "In My Players" : full ? `My Players is full (${MAX_PLAYERS})` : "Add to My Players"}
      onClick={() => toggleFavoritePlayer(id)}
    />
  );
}
