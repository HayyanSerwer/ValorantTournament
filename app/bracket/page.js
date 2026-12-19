import Tournament from "../tournament";
import { loadPage } from "../load-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bracket · Paki Gang Tournament V3" };

export default async function BracketPage() {
  return <Tournament view="bracket" {...await loadPage()} />;
}
