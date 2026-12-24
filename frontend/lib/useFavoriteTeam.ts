"use client";

import { localStore } from "@/lib/localStore";
import { FAVORITE_COOKIE } from "@/lib/site";

/*
 * The reader's favourite club. It pins that club's game to the front of the
 * scoreboard and puts a MY TEAM tab in the league bar. Its id is mirrored into
 * a cookie, the one copy a server render can read, so the custom stat board
 * opens filtered to it.
 */

export type FavoriteTeam = { id: number; name: string };

const store = localStore<FavoriteTeam | null>(
  "favoriteTeam",
  (raw) => {
    const v = raw as FavoriteTeam | null;
    return v && Number.isInteger(v.id) && typeof v.name === "string" ? v : null;
  },
  null,
);

export function setFavoriteTeam(team: FavoriteTeam | null) {
  document.cookie = team
    ? `${FAVORITE_COOKIE}=${team.id}; path=/; max-age=31536000; samesite=lax`
    : `${FAVORITE_COOKIE}=; path=/; max-age=0`;
  store.set(team);
}

/* A favourite starred before the cookie existed lives in storage alone; the
   league bar loads this module on every page, so it is copied across once. */
if (typeof window !== "undefined") {
  const fav = store.get();
  if (fav && !document.cookie.includes(`${FAVORITE_COOKIE}=`)) setFavoriteTeam(fav);
}

export const useFavoriteTeam = store.use;
