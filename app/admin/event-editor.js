"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { refreshRanks, saveEvent } from "./actions";
import { logout } from "../auth-actions";
import useLiveEvent from "../use-live-event";
import {
  balanceByes,
  clearedResults,
  emptyPairs,
  identityOrder,
  isIdentityOrder,
  randomDraw,
  replaceTeams,
  reseed,
  reseedCleared,
  resizeBracket,
  setByes,
  swapPositions,
} from "../../lib/admin-ops.mjs";
import { validateEvent } from "../../lib/event-schema.mjs";
import BracketBoard from "./bracket-board";
import DiscordPanel from "./discord-panel";
import { DetailsPanel, MatchPanel, TeamPanel, matchName } from "./panels";
import styles from "./admin.module.css";

const detailsPanel = { type: "details" };
const secureRandom = () =>
  crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export default function EventEditor({ event: initial, username }) {
  const { event: latest, connected, accept } = useLiveEvent(initial);
  const [snapshot, setSnapshot] = useState(initial);
  const size = snapshot.teams.length;
  const [order, setOrder] = useState(() => identityOrder(size));
  const [panel, setPanel] = useState(detailsPanel);
  const [panelDirty, setPanelDirty] = useState(false);
  const [result, setResult] = useState(null);
  // A Discord draw is a draft of every seed: { entries, seeds }.
  const [draw, setDraw] = useState(null);
  const [saving, startSaving] = useTransition();
  const [ranking, setRanking] = useState(false);

  // The seeding draft only makes sense for the bracket size it was made for.
  const seedDirty = order.length === size && !isIdentityOrder(order);
  const draftActive = seedDirty || draw !== null;
  const dirty = draftActive || panelDirty;
  const behind = latest.revision > snapshot.revision;
  const view = useMemo(() => {
    if (draw) return replaceTeams(snapshot, draw.seeds);
    return seedDirty ? reseed(snapshot, order) : snapshot;
  }, [snapshot, order, seedDirty, draw]);
  const draftCleared = useMemo(
    () =>
      draw
        ? clearedResults(snapshot, view)
        : seedDirty
          ? reseedCleared(snapshot, order)
          : [],
    [snapshot, view, order, seedDirty, draw],
  );
  const holes = useMemo(() => emptyPairs(view), [view]);
  // Applies the bye fix on top of whatever draft is showing.
  function fixByes() {
    const fix = balanceByes(view.teams);
    if (draw) setDraw({ ...draw, seeds: fix.map((from) => draw.seeds[from]) });
    else setOrder(fix.map((from) => (seedDirty ? order[from] : from)));
  }
  let drawError = "";
  if (draw)
    try {
      validateEvent(view);
    } catch (problem) {
      drawError = problem.message;
    }

  // With nothing unsaved, quietly follow other admins' changes.
  useEffect(() => {
    if (behind && !dirty && !saving) setSnapshot(latest);
  }, [behind, dirty, saving, latest]);

  // Progress messages stay up while ranks are being fetched.
  useEffect(() => {
    if (!result || result.error || ranking) return;
    const timer = setTimeout(() => setResult(null), 4000);
    return () => clearTimeout(timer);
  }, [result, ranking]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const confirmDiscard = () =>
    !dirty || window.confirm("Discard your unsaved changes?");

  function loadLatest() {
    if (!confirmDiscard()) return;
    setSnapshot(latest);
    setOrder(identityOrder(size));
    setDraw(null);
    setPanelDirty(false);
    setResult(null);
  }

  function submit(fields, done) {
    const form = new FormData();
    form.set("revision", String(snapshot.revision));
    for (const [key, value] of Object.entries(fields))
      form.set(key, String(value));
    setResult(null);
    startSaving(async () => {
      let response;
      try {
        response = await saveEvent(null, form);
      } catch {
        response = {
          error: true,
          message:
            "Could not reach the server. Your edits are kept; try again.",
        };
      }
      if (response.event) {
        setSnapshot(response.event);
        accept(response.event);
        done?.();
      }
      setResult(response);
    });
  }

  function openPanel(next) {
    if (draftActive && next.type !== "discord" && next.type !== "details") {
      setResult({
        error: true,
        message: draw
          ? "Save or cancel the draw before editing matches or teams."
          : "Save or undo the new seeding before editing matches or teams.",
      });
      return;
    }
    if (next.type === panel.type && next.id === panel.id) return;
    if (panelDirty && !window.confirm("Discard the edits in the open panel?"))
      return;
    setPanel(next);
    setPanelDirty(false);
    setResult(null);
    requestAnimationFrame(() =>
      document
        .getElementById("admin-panel")
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  }

  // Seeding and panel edits are separate drafts; only one at a time.
  function beginMove(interactive) {
    if (!panelDirty) return true;
    if (!interactive) {
      setResult({
        error: true,
        message: "Save or discard the open panel before moving teams.",
      });
      return false;
    }
    if (!window.confirm("Discard the edits in the open panel?")) return false;
    setPanelDirty(false);
    setPanel(detailsPanel);
    return true;
  }

  function startDraw(entries) {
    if (
      seedDirty &&
      !window.confirm("Replace your unsaved seeding with a draw?")
    )
      return;
    setOrder(identityOrder(size));
    setDraw({ entries, seeds: randomDraw(entries, secureRandom) });
    setResult(null);
  }

  function resize(nextSize) {
    let next;
    try {
      next = resizeBracket(snapshot, nextSize);
    } catch (problem) {
      setResult({ error: true, message: problem.message });
      return;
    }
    const lost = clearedResults(snapshot, next);
    if (
      lost.length &&
      !window.confirm(
        `Changing the bracket size clears ${lost.map(matchName).join(", ")}. Continue?`,
      )
    )
      return;
    submit({ kind: "size", size: nextSize });
  }

  // Looks up every rostered player's rank, a few per request, waiting
  // whenever the rank API asks us to slow down.
  async function fetchRanks() {
    setRanking(true);
    let cursor = 0;
    let failed = 0;
    try {
      for (;;) {
        let step;
        try {
          step = await refreshRanks(cursor);
        } catch {
          step = { error: "Could not reach the server. Try again." };
        }
        if (step.error) {
          setResult({ error: true, message: step.error });
          return;
        }
        failed += step.failed;
        cursor = step.next;
        if (step.done) {
          setResult({
            error: false,
            message: `Updated ${step.total - failed} of ${step.total} player ranks in the public Teams tab.${
              failed ? ` ${failed} lookups failed; any previously saved ranks were kept.` : ""
            }`,
          });
          return;
        }
        setResult({
          error: false,
          message: step.retryAfter
            ? `Fetching ranks: ${cursor}/${step.total}. Waiting ${step.retryAfter}s for the rank API…`
            : `Fetching ranks: ${cursor}/${step.total}…`,
        });
        if (step.retryAfter)
          await new Promise((done) => setTimeout(done, step.retryAfter * 1000));
      }
    } finally {
      setRanking(false);
    }
  }

  function toggleByes() {
    const next = setByes(snapshot, !snapshot.byes);
    const lost = clearedResults(snapshot, next);
    if (
      lost.length &&
      !window.confirm(
        `Turning byes off clears ${lost.map(matchName).join(", ")}. Continue?`,
      )
    )
      return;
    submit({ kind: "byes", byes: next.byes ? "on" : "off" });
  }

  // During a draw, drags rearrange the draft seeds; otherwise the seeding.
  // In later rounds the matches that feed each position move along with it.
  function swap(round, a, b) {
    if (a === b) return;
    const exchange = (list) => swapPositions(list, round, a, b);
    if (draw) setDraw({ ...draw, seeds: exchange(draw.seeds) });
    else setOrder(exchange);
    setPanel((current) =>
      current.type === "details" || current.type === "discord"
        ? current
        : detailsPanel,
    );
    setResult(null);
  }

  let sync;
  if (saving) sync = <span className={styles.saving}>Saving…</span>;
  else if (behind && dirty)
    sync = (
      <span className={styles.warn}>
        Another admin published changes.{" "}
        <button className={styles.linkButton} onClick={loadLatest}>
          Load latest
        </button>
      </span>
    );
  else if (!connected)
    sync = <span className={styles.warn}>Offline · retrying</span>;
  else if (dirty)
    sync = <span className={styles.pending}>Unsaved changes</span>;
  else sync = <span className={styles.ok}>All changes live</span>;

  const panelKey = `${panel.type}-${panel.id ?? ""}-${snapshot.revision}`;
  const draftCount = draftCleared.length;
  const clearLabel = `Clear ${draftCount} result${draftCount > 1 ? "s" : ""} & save`;
  const drawTeams = draw ? draw.entries.length : 0;
  const drawByes = draw ? draw.seeds.length - drawTeams : 0;
  const panelProps = {
    event: snapshot,
    saving,
    onDirty: setPanelDirty,
    onSave: (fields) => submit(fields, () => setPanelDirty(false)),
    onClose: () => openPanel(detailsPanel),
  };

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <Link
          className="back-link"
          href="/"
          onClick={(event) => {
            if (!confirmDiscard()) event.preventDefault();
          }}
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span>Public site</span>
        </Link>
        <h1 className={styles.title}>
          {snapshot.title} <span>Admin</span>
        </h1>
        <p className={styles.sync} role="status">
          {sync}
        </p>
        <span className={styles.user}>{username}</span>
        <form
          action={logout}
          onSubmit={(event) => {
            if (!confirmDiscard()) event.preventDefault();
          }}
        >
          <button className={styles.ghost}>Sign out</button>
        </form>
      </header>

      {result && (
        <p
          className={`${styles.flash} ${result.error ? styles.flashError : ""}`}
          role={result.error ? "alert" : "status"}
        >
          {result.message}
          {result.conflict && behind && (
            <button className={styles.linkButton} onClick={loadLatest}>
              Load latest
            </button>
          )}
        </p>
      )}

      <div className={styles.layout}>
        <section className={styles.boardColumn} aria-label="Bracket">
          {draw && (
            <div
              className={styles.seedBar}
              role="region"
              aria-label="Random draw"
            >
              <div>
                <strong>Random draw</strong>{" "}
                <span>
                  {drawTeams} team{drawTeams === 1 ? "" : "s"} in a{" "}
                  {draw.seeds.length}-seed bracket
                  {drawByes
                    ? `, ${drawByes} bye${drawByes > 1 ? "s" : ""}`
                    : ""}
                  . Drag to change pairings. Saving replaces all seeds
                  {draftCount
                    ? ` and clears ${draftCleared.map(matchName).join(", ")}`
                    : ""}
                  .
                </span>
                {drawError && (
                  <span className={styles.barError}> {drawError}</span>
                )}
              </div>
              <button
                className={styles.ghost}
                disabled={saving}
                onClick={() => setDraw(null)}
              >
                Cancel
              </button>
              <button
                className={styles.ghost}
                disabled={saving}
                onClick={() => startDraw(draw.entries)}
              >
                Reshuffle
              </button>
              <button
                className={draftCount ? styles.danger : styles.primary}
                disabled={saving || Boolean(drawError)}
                onClick={() =>
                  submit(
                    { kind: "import", seeds: JSON.stringify(draw.seeds) },
                    () => setDraw(null),
                  )
                }
              >
                {draftCount ? clearLabel : "Save draw"}
              </button>
            </div>
          )}
          {holes.length > 0 && (
            <div
              className={`${styles.seedBar} ${styles.warnBar}`}
              role="region"
              aria-label="Empty matches"
            >
              <div>
                <strong>
                  {holes.length === 1 ? "Empty match" : "Empty matches"}
                </strong>{" "}
                <span>
                  {holes.join(", ")} {holes.length === 1 ? "has" : "have"} no
                  teams, so the next-round opponent goes through without
                  playing. Fix byes moves a team from a full match into each
                  one; you can review it before saving.
                </span>
              </div>
              <button
                className={styles.primary}
                disabled={saving}
                onClick={fixByes}
              >
                Fix byes
              </button>
            </div>
          )}
          {seedDirty && !draw && (
            <div
              className={styles.seedBar}
              role="region"
              aria-label="New seeding"
            >
              <div>
                <strong>New seeding</strong>{" "}
                <span>
                  {draftCount
                    ? `Saving clears: ${draftCleared.map(matchName).join(", ")}.`
                    : "No results are affected."}
                </span>
              </div>
              <button
                className={styles.ghost}
                disabled={saving}
                onClick={() => setOrder(identityOrder(size))}
              >
                Undo
              </button>
              <button
                className={draftCount ? styles.danger : styles.primary}
                disabled={saving}
                onClick={() =>
                  submit({ kind: "seed", order: order.join(",") }, () =>
                    setOrder(identityOrder(size)),
                  )
                }
              >
                {draftCount ? clearLabel : "Save seeding"}
              </button>
            </div>
          )}
          <BracketBoard
            event={view}
            base={snapshot}
            order={
              draw
                ? identityOrder(draw.seeds.length)
                : seedDirty
                  ? order
                  : identityOrder(size)
            }
            selected={panel}
            disabled={saving}
            byes={snapshot.byes}
            onToggleByes={draftActive ? null : toggleByes}
            onResize={draftActive ? null : resize}
            onImport={() => openPanel({ type: "discord" })}
            onFetchRanks={ranking ? null : fetchRanks}
            onSwap={swap}
            onBeginMove={beginMove}
            onOpenMatch={(id) => openPanel({ type: "match", id })}
            onOpenTeam={(slot) => openPanel({ type: "team", id: slot })}
          />
        </section>
        <aside id="admin-panel" className={styles.panel}>
          {panel.type === "match" && (
            <MatchPanel key={panelKey} id={panel.id} {...panelProps} />
          )}
          {panel.type === "team" && (
            <TeamPanel key={panelKey} slot={panel.id} {...panelProps} />
          )}
          {panel.type === "discord" && (
            <DiscordPanel
              key="discord"
              event={snapshot}
              drawing={saving}
              onDraw={startDraw}
              onClose={() => openPanel(detailsPanel)}
            />
          )}
          {panel.type === "details" && (
            <DetailsPanel key={panelKey} {...panelProps} />
          )}
        </aside>
      </div>
    </main>
  );
}
