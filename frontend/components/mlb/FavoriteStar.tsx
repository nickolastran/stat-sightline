"use client";

import Star from "@/components/ui/Star";
import { setFavoriteTeam, useFavoriteTeam } from "@/lib/useFavoriteTeam";

/* The team page's toggle for making this club the reader's favourite. One
   favourite at a time, so starring a club replaces whichever was starred. */
export default function FavoriteStar({ id, name }: { id: number; name: string }) {
  const on = useFavoriteTeam()?.id === id;
  return (
    <Star
      on={on}
      label={on ? "Remove favorite team" : "Set as favorite team"}
      title={on ? "Your team" : "Make this your team"}
      onClick={() => setFavoriteTeam(on ? null : { id, name })}
    />
  );
}
