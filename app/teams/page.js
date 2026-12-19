import Tournament from "../tournament";
import { loadPage } from "../load-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Teams · Paki Gang Tournament V3" };

export default async function TeamsPage() {
  return <Tournament view="teams" {...await loadPage()} />;
}
