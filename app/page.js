import Tournament from "./tournament";
import { loadPage } from "./load-page";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Tournament view="overview" {...await loadPage()} />;
}
