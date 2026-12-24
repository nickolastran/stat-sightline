import type { NextConfig } from "next";

/*
 * Player and team pages are cached whole (`revalidate` in each page), which
 * only works for a URL with no query string to read. One that carries a
 * control's parameter is sent to the same page's uncached twin under `q/`,
 * and so is the Statcast tab, which waits seconds on Savant and has to stream.
 * The address bar never shows the `q`.
 *
 * The tab is matched as two letters or more so a rewritten URL can't match a
 * second time, nor the link-preview image next door.
 */
const uncached = (page: string, params: string[]) =>
  params.flatMap((key) =>
    ["", "/:tab([a-z]{2,})"].map((tab) => ({
      source: `/${page}/:id${tab}`,
      has: [{ type: "query" as const, key }],
      destination: `/${page}/:id/q${tab && "/:tab"}`,
    })),
  );

const nextConfig: NextConfig = {
  rewrites: async () => ({
    beforeFiles: [
      ...uncached("player", ["season", "group", "type", "over"]),
      { source: "/player/:id/statcast", destination: "/player/:id/q/statcast" },
      ...uncached("team", ["season", "type", "group", "half"]),
    ],
    afterFiles: [],
    fallback: [],
  }),
};

export default nextConfig;
