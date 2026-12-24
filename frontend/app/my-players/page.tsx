import type { Metadata } from "next";
import MyPlayers from "@/components/mlb/MyPlayers";

export const metadata: Metadata = {
  title: "My Players",
  description: "The players you follow: each one's season and last game.",
};

export default function MyPlayersPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-3 p-3">
      <MyPlayers />
    </div>
  );
}
