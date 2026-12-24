"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/*
 * Catches a cached page up. Next answers with an expired page once while it
 * builds the new one behind it, so on a quiet site the first reader in hours
 * would be left looking at hours-old numbers. Seeing an old render, this
 * swaps the new one in a few seconds later, in place.
 */
export default function Freshen({ at, seconds }: { at: number; seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    if (Date.now() - at < seconds * 1000) return;
    const id = setTimeout(() => router.refresh(), 5000);
    return () => clearTimeout(id);
  }, [at, seconds, router]);
  return null;
}
