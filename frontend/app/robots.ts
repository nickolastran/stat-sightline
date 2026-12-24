import type { MetadataRoute } from "next";

/*
 * No crawlers. Player, team and game pages render per request, and in December
 * 2026 bots walking them spent the month's CPU and paused the site. This asks;
 * vercel.json refuses the ones that name themselves, before a function runs.
 * Both have to change to let search engines back in.
 *
 * The link-preview fetchers stay: they only read what someone posts.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", disallow: "/" },
      {
        userAgent: [
          "Twitterbot",
          "facebookexternalhit",
          "LinkedInBot",
          "Slackbot",
          "Discordbot",
          "TelegramBot",
          "redditbot",
        ],
        allow: "/",
      },
    ],
  };
}
