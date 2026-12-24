"use client";

import { localStore } from "@/lib/localStore";
import { MAX_PLAYERS } from "@/lib/myPlayers";

/* The players the reader has starred, in the order they starred them. They
   put a MY PLAYERS tab in the league bar and fill the page behind it. */

const store = localStore<number[]>(
  "favoritePlayers",
  (raw) => (Array.isArray(raw) ? raw.filter((id) => Number.isInteger(id) && id > 0) : []),
  [],
);

export const useFavoritePlayers = store.use;

/** Star a player, or un-star them. Nothing happens once the list is full. */
export function toggleFavoritePlayer(id: number) {
  const ids = store.get();
  const on = ids.includes(id);
  if (!on && ids.length >= MAX_PLAYERS) return;
  store.set(on ? ids.filter((i) => i !== id) : [...ids, id]);
}
