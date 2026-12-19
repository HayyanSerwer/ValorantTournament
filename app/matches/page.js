import Tournament from "../tournament";
import { loadPage } from "../load-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Matches · Paki Gang Tournament V3" };

export default async function MatchesPage({ searchParams }) {
  const { stage } = await searchParams;
  return (
    <Tournament
      view="matches"
      stage={typeof stage === "string" ? stage : ""}
      {...await loadPage()}
    />
  );
}
