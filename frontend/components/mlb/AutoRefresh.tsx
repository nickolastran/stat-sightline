"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/*
 * Keeps a live game page current. The panels are server-rendered off requests
 * that revalidate every fifteen seconds, so re-asking the server on a timer is
 * the whole of it — no client fetching, no second copy of the parsing.
 *
 * Only while the tab is on screen: one left open behind others would otherwise
 * re-render the game on the server until the last out. Coming back to it
 * refreshes at once rather than on the next tick.
 */
export default function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) router.refresh();
    };
    const id = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return null;
}
