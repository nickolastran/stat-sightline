import NextLink from "next/link";

/*
 * The site's link: next/link with prefetching off. Left on, every link that
 * scrolls into view asks the server for its page, and with a menu, a strip of
 * tabs and a table of players on screen one page view came to some 200
 * requests — which is what spent December 2026's CPU. Import this one, not
 * next/link; pass `prefetch` where a page is worth loading ahead.
 */
export default function Link(props: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
