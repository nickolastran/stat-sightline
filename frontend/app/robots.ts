import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/*
 * Player, team and game pages render per request, and every season picker,
 * tab and stat group multiplies them — a crawler following those links walks
 * millions of URLs and bills each one as CPU. The clean URLs carry the
 * canonicals and the sitemap, so the query-string variants are kept out, and
 * so are the tabs under each player and team.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        /* The preview card sits under the player's path like a tab does. */
        allow: ["/", "/player/*/opengraph-image"],
        disallow: [
          "/*?",
          "/game/",
          "/api/",
          "/stats/*/csv",
          "/player/*/",
          "/team/*/",
        ],
      },
      /* An SEO tool's crawler, and nine requests in ten in December 2026. */
      { userAgent: "SemrushBot", disallow: "/" },
      /* X's unfurler obeys robots.txt and would skip game pages and every
         ?q= Ask link. It only fetches what someone posts, so it crawls
         nothing — let it see everything. */
      { userAgent: "Twitterbot", allow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
