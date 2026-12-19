import Link from "next/link";
import { readJson, updateJson } from "../../lib/json-store.mjs";
import {
  StoreConfigError,
  emptyRevvStore,
  explorantConfig,
  fetchRevvStore,
  isStale,
  nextReset,
} from "../../lib/revv-store.mjs";
import LaughButton from "./laugh-button";
import styles from "./revv.module.css";

// Not linked anywhere on the site and kept out of search engines.
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Laugh at Revv's market",
  robots: { index: false, follow: false },
};

const RECORD = "revv-store.json";
// After a failed refresh, wait this long before asking Explorant again.
const RETRY_AFTER = 15 * 60000;

// The first visit after each daily reset refreshes the saved store; every
// other visit reads it from the database. So Explorant sees about one sign-in
// a day, however many people open the page.
async function loadStore() {
  const saved = await readJson(RECORD, emptyRevvStore).catch(() => emptyRevvStore);
  if (!isStale(saved)) return { saved };
  const failed = Date.parse(saved.failedAt || "");
  if (Number.isFinite(failed) && Date.now() - failed < RETRY_AFTER)
    return { saved, problem: "Couldn't refresh the store. Showing the last one." };
  let config;
  try {
    config = explorantConfig();
  } catch (error) {
    if (error instanceof StoreConfigError) return { saved, problem: error.message };
    throw error;
  }
  try {
    const store = await fetchRevvStore(config);
    const next = { fetchedAt: new Date().toISOString(), failedAt: "", store };
    await updateJson(RECORD, emptyRevvStore, () => next);
    return { saved: next };
  } catch (error) {
    console.error("Revv store refresh failed:", error.message);
    await updateJson(RECORD, emptyRevvStore, (current) => ({
      ...current,
      failedAt: new Date().toISOString(),
    })).catch(() => {});
    return { saved, problem: "Couldn't refresh the store. Showing the last one." };
  }
}

const TIER_COLORS = {
  select: "#5a9fe2",
  deluxe: "#009587",
  premium: "#d1548d",
  exclusive: "#f5955b",
  ultra: "#fad663",
};

const ROASTS = [
  "Riot looked at revv and thought: this.",
  "Not even the bots would buy this.",
  "Bundle leftovers, served fresh daily.",
  "Skin of the day, regret of the year.",
  "Peak \"I'll just save my VP\" energy.",
  "The algorithm knows. The algorithm is laughing.",
  "Would look great on a gun that never hits.",
];

// Same line for the same skin all day, a new mix tomorrow.
function roast(skin, day) {
  if (/\bclassic\b/i.test(skin.name)) return "A Classic. In the shop. On purpose.";
  let hash = day;
  for (const char of skin.name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ROASTS[hash % ROASTS.length];
}

const vp = (value) => (value === null ? "?" : value.toLocaleString("en-US"));

function untilReset(now) {
  const minutes = Math.max(0, Math.round((nextReset(now) - now) / 60000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export default async function RevvPage() {
  const { saved, problem } = await loadStore();
  const store = saved.store;
  const now = Date.now();
  const day = Math.floor(now / 86400000);
  const total = store?.daily.reduce((sum, skin) => sum + (skin.price || 0), 0) ?? 0;
  return (
    <main className={styles.page}>
      <Link className="back-link" href="/">
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14">
          <path
            d="M10 3 5 8l5 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>Back to tournament</span>
      </Link>

      <header className={styles.head}>
        <span className={styles.eyebrow}>Classified</span>
        <div className={styles.titleRow}>
          <h1>Laugh at Revv&apos;s market</h1>
          <LaughButton />
        </div>
        <p>
          {store?.player || "revvness"}&apos;s daily VALORANT shop. New disappointment
          every day at 05:00 PKT, next one in {untilReset(now)}.
        </p>
      </header>

      {problem && <p className={styles.problem}>{problem}</p>}

      {store ? (
        <>
          <ul className={styles.grid}>
            {store.daily.map((skin, index) => {
              const color = TIER_COLORS[skin.tier.toLowerCase()] || "var(--line-strong)";
              return (
                <li
                  key={`${skin.name}-${index}`}
                  className={styles.card}
                  style={{ "--tier": color, "--i": index }}
                >
                  <div className={styles.art}>
                    {skin.icon && (
                      <img src={skin.icon} alt="" loading="lazy" decoding="async" />
                    )}
                  </div>
                  <div className={styles.info}>
                    <span className={styles.tier}>
                      {skin.tierIcon && <img src={skin.tierIcon} alt="" width={14} height={14} />}
                      {skin.tier || "Skin"}
                    </span>
                    <h2>{skin.name}</h2>
                    <p className={styles.roast}>{roast(skin, day)}</p>
                  </div>
                  <span className={styles.price}>
                    {vp(skin.price)} <small>VP</small>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className={styles.total}>
            Whole shop: <strong>{vp(total)} VP</strong>. Taste not included.
          </p>
          <p className={styles.stamp}>
            Updated{" "}
            {new Date(saved.fetchedAt).toLocaleString("en-GB", {
              timeZone: "Asia/Karachi",
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            PKT
          </p>
        </>
      ) : (
        <p className={styles.empty}>No market loaded yet. Revv got lucky today.</p>
      )}
    </main>
  );
}
