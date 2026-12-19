"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { logout } from "./auth-actions";
import useLiveEvent from "./use-live-event";
import { resolveBracket, stagesFor } from "../lib/bracket.mjs";
import { PLAYERS } from "../lib/format.mjs";
import { rankIcon, rankKey, teamRank } from "../lib/ranks.mjs";

const TeamContext = createContext({ teams: [], byId: {} });
const NAV = [
  ["overview", "/", "Overview"],
  ["matches", "/matches", "Matches"],
  ["bracket", "/bracket", "Bracket"],
  ["teams", "/teams", "Teams"],
];

const seed = (slot) => String(slot).padStart(2, "0");
const STAR = "0,-1 0.235,-0.324 0.951,-0.309 0.38,0.124 0.588,0.809 0,0.4 -0.588,0.809 -0.38,0.124 -0.951,-0.309 -0.235,-0.324";

// Pakistan flag: white hoist band, green field, crescent and star.
function Flag({ className = "flag" }) {
  return (
    <svg className={className} viewBox="0 0 30 20" role="img" aria-label="Pakistan">
      <rect width="30" height="20" fill="#01411c" />
      <rect width="7.5" height="20" fill="#fff" />
      <circle cx="19.5" cy="10" r="6" fill="#fff" />
      <circle cx="21" cy="8.6" r="5.3" fill="#01411c" />
      <polygon points={STAR} fill="#fff" transform="translate(22.7 7) scale(1.9) rotate(40)" />
    </svg>
  );
}
const statusLabel = (match) =>
  match.status === "pending"
    ? "Upcoming"
    : match.status === "live"
      ? "Live"
      : "Final";

// "R32-5 winner" reads as "Alpha / Bravo" once both teams in R32-5 are known,
// otherwise as "Winner of R32-5".
function feeder(slot, teams, byId) {
  const id = slot.replace(/ winner$/, "");
  const names = byId[id]?.slots.map((s) =>
    typeof s === "number" ? teams[s - 1] || `Team ${seed(s)}` : null,
  );
  const from = `Winner of ${id}`;
  return { label: names?.every(Boolean) ? names.join(" / ") : from, from };
}

function Team({ slot, compact = false, empty = false }) {
  const { teams, byId } = useContext(TeamContext);
  if (slot === null)
    return (
      <span className={`team ${compact ? "compact" : ""} is-bye`}>
        <span className="team-emblem" />
        <span className="team-name">{empty ? "No team" : "Bye"}</span>
      </span>
    );
  const numbered = typeof slot === "number";
  const teamName = numbered ? teams[slot - 1] : null;
  if (!numbered) {
    const { label, from } = feeder(slot, teams, byId);
    return (
      <span className={`team ${compact ? "compact" : ""} is-tbd`}>
        <span className="team-emblem" aria-hidden="true">?</span>
        <span className="team-name" title={compact ? from : undefined}>
          {label}
          {!compact && <small>{label === from ? "To be determined" : from}</small>}
        </span>
      </span>
    );
  }
  return (
    <span className={`team ${compact ? "compact" : ""} ${teamName ? "" : "is-tbd"}`}>
      <span className="team-emblem" aria-hidden="true">{numbered ? seed(slot) : "?"}</span>
      <span className="team-name" title={compact ? teamName || undefined : undefined}>
        {teamName || (numbered ? `Team ${seed(slot)}` : slot)}
        {!compact && (
          <small>
            {teamName
              ? `Seed ${seed(slot)}`
              : numbered
                ? "Awaiting roster"
                : "To be determined"}
          </small>
        )}
      </span>
    </span>
  );
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Reads the first "25 Dec" out of the free-text dates. The rest of the text
// ("final on 27 Dec") becomes the subtitle.
function parseStart(dates) {
  const found = /(\d{1,2})\s+([a-z]{3})[a-z]*/i.exec(dates || "");
  const month = found ? MONTHS.indexOf(found[2].toLowerCase()) : -1;
  if (month < 0) return null;
  const rest = dates.slice(found.index + found[0].length).replace(/^[\s,.;:-]+/, "");
  return {
    day: Number(found[1]),
    month,
    label: found[2].slice(0, 3).toUpperCase(),
    rest: rest ? rest[0].toUpperCase() + rest.slice(1) : "",
  };
}

// Whole days until the start, counted on the visitor's clock after mount so
// the server render never disagrees with the browser.
function useDaysUntil(start) {
  const [days, setDays] = useState(null);
  useEffect(() => {
    if (!start) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let target = new Date(today.getFullYear(), start.month, start.day);
    // A date well in the past means next year's event.
    if (target - today < -60 * 86400000)
      target = new Date(today.getFullYear() + 1, start.month, start.day);
    setDays(Math.round((target - today) / 86400000));
  }, [start]);
  return days;
}

function Sidebar({ event, fixtures, stages, champion, confirmed }) {
  const start = useMemo(() => parseStart(event.dates), [event.dates]);
  const days = useDaysUntil(start);
  const started = fixtures.some((match) => match.status !== "pending");
  const countdown = champion
    ? "Finished"
    : started || (days !== null && days < 0)
      ? "Underway"
      : days === 0
        ? "Starts today"
        : days === 1
          ? "Starts tomorrow"
          : days
            ? `Starts in ${days} days`
            : "";
  const played = (match) => !match.bye && !match.empty;
  const rounds = stages.map((name) => {
    const matches = fixtures.filter((match) => match.stage === name && played(match));
    const done = matches.filter((match) => match.status === "completed").length;
    return {
      name,
      matches,
      done,
      live: matches.some((match) => match.status === "live"),
      complete: matches.length > 0 && done === matches.length,
    };
  });
  const current = rounds.findIndex((round) => !round.complete);
  const final = fixtures.at(-1);
  const byes = fixtures.filter((match) => match.round === 0 && match.bye).length;
  const [prize, ...prizeRest] = String(event.prize || "").split(/,\s+/);
  return (
    <aside className="left-sidebar">
      <p className="side-eyebrow">Event</p>
      <div className="side-when">
        {start ? (
          <span className="side-cal" aria-hidden="true">
            <b>{start.day}</b>
            <span>{start.label}</span>
          </span>
        ) : null}
        <span className="side-when-text">
          <strong>{start ? "Day one" : event.dates}</strong>
          {start?.rest && <small>{start.rest}</small>}
          {countdown && (
            <em className={champion ? "is-done" : ""}>{countdown}</em>
          )}
        </span>
      </div>

      <p className="side-eyebrow road-title">Road to the final</p>
      <ol className="side-road">
        {rounds.map((round, index) => {
          const isFinal = index === rounds.length - 1;
          const state = round.complete
            ? "is-done"
            : index === current
              ? "is-next"
              : "";
          return (
            <li key={round.name} className={`${state} ${isFinal ? "is-final" : ""}`}>
              <Link href={isFinal ? "/bracket" : `/matches?stage=${encodeURIComponent(round.name)}`}>
                <span className="side-round-name">
                  {round.name}
                  {index === current && !champion && (
                    <span className={`side-tag ${round.live ? "live" : ""}`}>
                      {round.live ? "Live" : "Up next"}
                    </span>
                  )}
                </span>
                <span className="side-round-count">
                  {isFinal
                    ? final.format
                    : `${round.done}/${round.matches.length}`}
                </span>
                {isFinal ? (
                  <span className="side-round-meta">
                    {champion
                      ? `Won by ${event.teams[champion - 1]}`
                      : final.status === "live"
                        ? "Playing now"
                        : start?.rest.replace(/^final on\s*/i, "") || "To be played"}
                  </span>
                ) : (
                  <span className="side-bar" aria-hidden="true">
                    {round.matches.map((match) => (
                      <i
                        key={match.id}
                        className={
                          match.status === "completed"
                            ? "done"
                            : match.status === "live"
                              ? "live"
                              : ""
                        }
                      />
                    ))}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>

      <dl className="side-stats">
        <div>
          <dt>Teams</dt>
          <dd>{confirmed}</dd>
        </div>
        <div>
          <dt>Byes</dt>
          <dd>{byes}</dd>
        </div>
        <div>
          <dt>Matches</dt>
          <dd>{fixtures.filter(played).length}</dd>
        </div>
      </dl>
      {prize && (
        <div className="side-prize">
          <span>Prize</span>
          <strong>
            {prize}
            {prizeRest.length > 0 && <small>{prizeRest.join(", ")}</small>}
          </strong>
        </div>
      )}
      <p className="sidebar-note">
        A community-run event. Not affiliated with Riot Games.
      </p>
    </aside>
  );
}

// Secret way to /revv: a faint cat in the bottom-right corner that pops up when
// the cursor finds it. A button rather than a link, so the browser doesn't show
// a URL status bubble when it's hovered.
function SecretCorner() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="secret-corner"
      tabIndex={-1}
      aria-label="Secret"
      onPointerEnter={() => router.prefetch("/revv")}
      onClick={() => router.push("/revv")}
    >
      <span aria-hidden="true">😹</span>
    </button>
  );
}

// Scores re-mount (and replay their flash) only when a poll changed them.
function Score({ match, index, flash }) {
  const pending = match.status === "pending";
  const value = pending ? "–" : match.scores[index];
  const won = match.winner !== null && match.winner === match.slots[index];
  return (
    <span
      key={flash ? `${value}-${flash}` : "static"}
      className={`score ${flash ? "flash" : ""} ${won ? "won" : ""}`}
    >
      {pending ? <><span aria-hidden="true">{value}</span><span className="sr-only">No score yet</span></> : value}
      {won && <><span className="win-mark" aria-hidden="true">✓</span><span className="sr-only"> Winner</span></>}
    </span>
  );
}

function Bracket({ fixtures, stages, flashes }) {
  const { teamRanks } = useContext(TeamContext);
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);
  const traced = hovered ?? selected;
  const rounds = useMemo(() => stages.map((stage) =>
    fixtures.filter((match) => match.stage === stage),
  ), [fixtures, stages]);
  return (
    <div className="bracket-scroll" role="region" aria-label="Playoff bracket, scroll horizontally for later rounds" tabIndex={0}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        setSelected(null);
        setHovered(null);
      }}>
      <div
        className="bracket"
        data-tracing={traced !== null || undefined}
        style={{
          "--rounds": stages.length,
          "--first": rounds[0].length,
        }}
      >
        {stages.map((stage, index) => (
          <div
            className={`bracket-round ${index === 0 ? "first" : ""} ${
              index === stages.length - 1 ? "last" : ""
            }`}
            key={stage}
            style={{
              "--n": rounds[index].length,
            }}
          >
            <div className="round-heading">
              {stage}
              <span>{stage === "Grand final" ? "Bo3" : "Bo1"}</span>
            </div>
            <div className="round-matches">
              {rounds[index]
                .map((match) => (
                  <div
                    className={`bracket-match ${match.winner ? "decided" : ""} ${
                      match.status === "live" ? "is-live" : ""
                    } ${match.empty ? "is-empty" : ""}`}
                    key={match.id}
                  >
                    <div className="bracket-match-label">
                      {match.id}
                      <span className={`pill status-${match.status}`}>
                        {match.bye ? "Bye" : match.empty ? "Empty" : statusLabel(match)}
                      </span>
                    </div>
                    {match.slots.map((slot, scoreIndex) => {
                      const traceable = typeof slot === "number";
                      const Row = traceable ? "button" : "div";
                      return (
                        <Row
                          className={`bracket-team ${
                            slot !== null && match.winner === slot ? "winner" : ""
                          } ${match.winner && match.winner !== slot ? "loser" : ""} ${
                            traceable && traced === slot ? "traced" : ""
                          }`}
                          key={scoreIndex}
                          type={traceable ? "button" : undefined}
                          aria-pressed={traceable ? selected === slot : undefined}
                          onPointerEnter={traceable ? (event) => {
                            if (event.pointerType === "mouse") setHovered(slot);
                          } : undefined}
                          onPointerLeave={traceable ? () => setHovered(null) : undefined}
                          onClick={traceable ? () => {
                            setHovered(null);
                            setSelected((current) => current === slot ? null : slot);
                          } : undefined}
                        >
                          <Team slot={slot} compact empty={match.empty} />
                          {traceable && teamRanks[slot - 1] && (
                            <img
                              className="avg-rank"
                              src={rankIcon(teamRanks[slot - 1].tier)}
                              alt={`Team average ${teamRanks[slot - 1].name}`}
                              title={`Team average: ${teamRanks[slot - 1].name}`}
                              width={22}
                              height={22}
                              loading="lazy"
                              decoding="async"
                            />
                          )}
                          <Score
                            match={match}
                            index={scoreIndex}
                            flash={flashes[match.id]}
                          />
                        </Row>
                      );
                    })}
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 1.4;
const clampZoom = (value) =>
  Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)) * 100) / 100;

// The bracket page: a fixed-height stage you drag around (or scroll inside)
// instead of the whole page scrolling, with zoom and fit-to-width controls.
function BracketStage({ fixtures, stages, flashes }) {
  const stageRef = useRef(null);
  const drag = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);

  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  // Scales the bracket so every round fits the stage's width. The zoomed
  // content's width divided by the current zoom gives its natural width.
  const fit = useCallback(() => {
    const el = stageRef.current;
    const content = el?.firstElementChild;
    if (!content) return;
    const style = getComputedStyle(el);
    const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const natural = content.getBoundingClientRect().width / zoomRef.current;
    setZoom(clampZoom(Math.min(1, room / natural)));
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(frame);
  }, [fit, stages.length]);

  // The stage fills the window below it, so only the stage scrolls.
  useEffect(() => {
    const el = stageRef.current;
    const size = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(420, window.innerHeight - top - 20)}px`;
    };
    size();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, []);

  // Ctrl/Cmd + wheel (and trackpad pinch) zooms; a plain wheel scrolls.
  useEffect(() => {
    const el = stageRef.current;
    const onWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) => clampZoom(current * (event.deltaY > 0 ? 0.92 : 1.08)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function onPointerDown(event) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const el = stageRef.current;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      moved: false,
      id: event.pointerId,
    };
  }
  function onPointerMove(event) {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!state.moved && Math.hypot(dx, dy) < 5) return;
    if (!state.moved) {
      state.moved = true;
      stageRef.current.setPointerCapture(state.id);
      setDragging(true);
    }
    stageRef.current.scrollLeft = state.left - dx;
    stageRef.current.scrollTop = state.top - dy;
  }
  function endDrag() {
    if (!drag.current) return;
    // Leave the "moved" flag for the click that follows a drag to swallow.
    const moved = drag.current.moved;
    drag.current = moved ? { moved: true, ended: true } : null;
    setDragging(false);
  }
  function swallowDragClick(event) {
    if (drag.current?.ended) {
      event.preventDefault();
      event.stopPropagation();
    }
    drag.current = null;
  }

  return (
    <>
      <div className="stage-bar">
        <span className="stage-hint">
          Drag to move around · Click a team to trace its run
        </span>
        <div className="zoom-controls" role="group" aria-label="Zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= ZOOM_MIN}
            onClick={() => setZoom((current) => clampZoom(current - 0.1))}
          >
            −
          </button>
          <span className="zoom-value" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= ZOOM_MAX}
            onClick={() => setZoom((current) => clampZoom(current + 0.1))}
          >
            +
          </button>
          <button type="button" className="zoom-fit" onClick={fit}>
            Fit
          </button>
        </div>
      </div>
      <div
        ref={stageRef}
        className={`bracket-stage ${dragging ? "is-dragging" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={swallowDragClick}
      >
        <div className="bracket-zoom" style={{ zoom }}>
          <Bracket fixtures={fixtures} stages={stages} flashes={flashes} />
        </div>
      </div>
    </>
  );
}

// Tracks which matches changed between polls so only they animate.
function useMatchFlashes(fixtures, revision) {
  const previous = useRef(null);
  const [flashes, setFlashes] = useState({});
  useEffect(() => {
    const snapshot = Object.fromEntries(
      fixtures.map((match) => [
        match.id,
        `${match.status}|${match.scores.join("-")}|${match.winner}`,
      ]),
    );
    if (previous.current) {
      const changed = {};
      for (const [id, value] of Object.entries(snapshot))
        if (previous.current[id] !== value) changed[id] = revision;
      if (Object.keys(changed).length) setFlashes(changed);
    }
    previous.current = snapshot;
    // fixtures is derived from the event; the revision captures every change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);
  return flashes;
}

// A player's saved competitive rank: icon, tier name and RR.
function Rank({ rank }) {
  if (!rank || rank.error)
    return <span className="rank none">{rank ? "No rank found" : ""}</span>;
  const label = (rank.tier === 0 ? "Unranked" : rank.name)
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return (
    <span className="rank">
      <img
        src={rankIcon(rank.tier)}
        alt=""
        width={24}
        height={24}
        loading="lazy"
        decoding="async"
      />
      <span>
        {label}
        {rank.tier > 0 && rank.rr !== null && <small>{rank.rr} RR</small>}
      </span>
    </span>
  );
}

export default function Home({
  view = "overview",
  stage: initialStage = "",
  event: initialEvent,
  ranks: initialRanks,
  signedIn,
  isAdmin,
}) {
  const { event, connected, ranks } = useLiveEvent(
    initialEvent,
    initialRanks,
    view === "teams" || view === "bracket",
  );
  const fixtures = useMemo(() => resolveBracket(event), [event]);
  const stages = useMemo(() => stagesFor(event.teams.length), [event.teams.length]);
  const flashes = useMatchFlashes(fixtures, event.revision);
  const champion = fixtures.find((match) => match.id === "GF").winner;
  const live = fixtures.some((match) => match.status === "live");
  const confirmed = event.teams.filter(Boolean).length;
  const [pickedFilter, setMatchFilter] = useState(null);
  const matchFilter = pickedFilter ?? (champion ? "Results" : "Upcoming");
  const [pickedStage, setStage] = useState(initialStage || "All stages");
  // A resize can remove the picked round (e.g. Round of 32 after shrinking).
  // Fall back to every stage instead of showing an empty list.
  const stage = stages.includes(pickedStage) ? pickedStage : "All stages";
  const [expandedMatch, setExpandedMatch] = useState(null);
  const visibleMatches = fixtures.filter(
    (match) =>
      !match.bye &&
      !match.empty &&
      (matchFilter === "Results"
        ? match.status === "completed"
        : match.status !== "completed") &&
      (view === "overview" || stage === "All stages" || match.stage === stage),
  );
  if (matchFilter !== "Results")
    visibleMatches.sort((first, second) => Number(second.status === "live") - Number(first.status === "live"));
  const shownMatches = view === "overview" ? visibleMatches.slice(0, 6) : visibleMatches;
  const teamContext = useMemo(
    () => ({
      teams: event.teams,
      byId: Object.fromEntries(fixtures.map((match) => [match.id, match])),
      teamRanks: event.rosters.map((roster, index) =>
        event.teams[index] ? teamRank(roster, ranks, PLAYERS) : null,
      ),
    }),
    [event.teams, event.rosters, fixtures, ranks],
  );
  const pageTitle = { matches: "Matches", bracket: "Bracket", teams: "Teams" }[view];
  return (
    <TeamContext.Provider value={teamContext}>
      {/* One wrapper element: Next.js measures a page's top-level elements to
          decide where to scroll after navigation, and the off-screen skip link
          on its own made it jump to the bottom. */}
      <div className="page-shell">
      <a className="skip-link" href="#event-content">
        Skip to content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" href="/" aria-label="Paki Gang home">
            <span className="brand-symbol" aria-hidden="true">
              PG
            </span>
            <span className="brand-name">Paki Gang</span>
          </Link>
          <nav className="main-nav" aria-label="Main navigation">
            {NAV.map(([key, href, label]) => (
              <Link
                key={key}
                href={href}
                className={view === key ? "active" : ""}
                aria-current={view === key ? "page" : undefined}
              >
                {label}
                {key === "teams" && <span className="count">{confirmed}</span>}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <span
              className={`sync-label ${connected ? "" : "offline"}`}
              role="status"
              title={connected ? "Scores update live" : "Reconnecting"}
            >
              <i aria-hidden="true" />
              <span>{connected ? "Live" : "Reconnecting"}</span>
            </span>
            {signedIn ? (
              <div className="header-account">
                {isAdmin && (
                  <Link className="account-link" href="/admin">
                    <span className="account-dot" aria-hidden="true" />
                    Admin
                  </Link>
                )}
                <form action={logout}>
                  <button
                    className="account-icon"
                    aria-label="Sign out"
                    title="Sign out"
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M8 4H4v12h4M12 6l4 4-4 4M16 10H8" />
                    </svg>
                  </button>
                </form>
              </div>
            ) : (
              <Link className="account-link quiet" href="/signin">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className={`site-container view-${view}`}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <span>Paki Gang</span>
          <span aria-hidden="true">/</span>
          {pageTitle ? (
            <>
              <Link href="/">{event.title}</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{pageTitle}</span>
            </>
          ) : (
            <span aria-current="page">{event.title}</span>
          )}
        </nav>
        {view === "overview" ? (
        <section className="event-hero" aria-labelledby="event-title">
            <div className="hero-art" aria-hidden="true">
              <span className="shard shard-a" />
              <span className="shard shard-b" />
              <span className="shard shard-c" />
              <svg className="crescent" viewBox="0 0 100 100">
                <mask id="crescent-cut">
                  <rect width="100" height="100" fill="#fff" />
                  <circle cx="56" cy="42" r="35" fill="#000" />
                </mask>
                <circle cx="46" cy="52" r="40" fill="currentColor" mask="url(#crescent-cut)" />
                <polygon
                  points={STAR}
                  fill="currentColor"
                  transform="translate(70 26) scale(12) rotate(40)"
                />
              </svg>
            </div>
            <div className="event-hero-content">
              <div className="hero-tags">
                <span
                  className={`status ${live ? "is-live" : champion ? "is-done" : ""}`}
                >
                  <i />
                  {champion
                    ? "Completed"
                    : live
                      ? "Match in progress"
                      : "Community tournament"}
                </span>
                <span className="hero-date">{event.dates}</span>
              </div>
              <h1 id="event-title">{event.title}</h1>
              <p className="hero-sub">
                <Flag /> VALORANT 2v2 Skirmish
              </p>
            </div>
            <dl className="event-meta">
              <div>
                <dt>Format</dt>
                <dd>Single elimination</dd>
              </div>
              <div>
                <dt>Teams</dt>
                <dd>
                  <b>{confirmed}</b> registered
                </dd>
              </div>
              <div>
                <dt>Server</dt>
                <dd>{event.server}</dd>
              </div>
              <div className="prize">
                <dt>Prize pool</dt>
                <dd>{event.prize}</dd>
              </div>
              <div>
                <dt>Rules</dt>
                <dd>Everything is allowed</dd>
              </div>
            </dl>
          </section>
        ) : (
          <header className="page-head">
            <h1>{pageTitle}</h1>
            <span>
              {event.title} · {event.dates}
            </span>
          </header>
        )}
        {champion && view !== "bracket" && (
          <div className="champion-banner">
            <span className="champion-label">Tournament winner</span>
            <strong>{event.teams[champion - 1]}</strong>
          </div>
        )}
        {view === "bracket" ? (
          <section className="bracket-page" id="event-content" aria-label="Playoff bracket">
            <BracketStage fixtures={fixtures} stages={stages} flashes={flashes} />
          </section>
        ) : (
          <div className="content-layout">
            <Sidebar
              event={event}
              fixtures={fixtures}
              stages={stages}
              champion={champion}
              confirmed={confirmed}
            />
            <section className="main-panel" id="event-content" tabIndex={-1}>
              <div className="panel-enter">
                {(view === "overview" || view === "matches") && (
                  <>
                    {view === "overview" && (
                      <div className="section-title">
                        <h2>Match schedule</h2>
                      </div>
                    )}
                  <div className="match-toolbar">
                      <div className="filter-buttons" role="group" aria-label="Match status">
                        {["Upcoming", "Results"].map((filter) => (
                          <button
                            key={filter}
                            aria-pressed={matchFilter === filter}
                            onClick={() => setMatchFilter(filter)}
                          >
                            {filter}
                          </button>
                        ))}
                      </div>
                      {view === "matches" ? (
                        <select
                          aria-label="Filter by stage"
                          value={stage}
                          onChange={(event) => setStage(event.target.value)}
                        >
                          <option>All stages</option>
                          {stages.map((name) => (
                            <option key={name}>{name}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="toolbar-note">{event.dates}</span>
                      )}
                    </div>
                    {visibleMatches.length === 0 ? (
                      <div className="empty-state">
                        <h3>
                          {matchFilter === "Results"
                            ? "No results yet"
                            : "No upcoming matches"}
                        </h3>
                        <p>
                          {matchFilter === "Results"
                            ? "Finished matches show up here as soon as an admin enters the score."
                            : "Nothing is scheduled right now. Played matches are under Results."}
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="match-list">
                          {shownMatches.map((match) => {
                            const open = expandedMatch === match.id;
                            return (
                              <div className="match-entry" key={match.id}>
                                <button
                                  className={`match-row status-row-${match.status}`}
                                  aria-expanded={open}
                                  aria-controls={`detail-${match.id}`}
                                  onClick={() =>
                                    setExpandedMatch(open ? null : match.id)
                                  }
                                >
                                  <span className="match-time">
                                    {match.scheduled || "TBA"}
                                    <small>{match.format === "BO3" ? "Bo3" : "Bo1"}</small>
                                  </span>
                                  <span className="match-teams">
                                    {match.slots.map((slot, index) => (
                                      <span
                                        className={`match-side ${
                                          match.winner && match.winner === slot
                                            ? "winner"
                                            : match.winner
                                              ? "loser"
                                              : ""
                                        }`}
                                        key={index}
                                      >
                                        <Team slot={slot} compact />
                                        <Score
                                          match={match}
                                          index={index}
                                          flash={flashes[match.id]}
                                        />
                                      </span>
                                    ))}
                                  </span>
                                  <span className="match-stage">
                                    {match.stage}
                                    <small>{match.id}</small>
                                  </span>
                                  <span className={`pill status-${match.status}`}>
                                    {statusLabel(match)}
                                  </span>
                                  <span className="expand-icon" aria-hidden="true" />
                                </button>
                                {open && (
                                  <div
                                    className="match-detail"
                                    id={`detail-${match.id}`}
                                  >
                                    <strong>
                                      {match.id},{" "}
                                      {match.format === "BO3"
                                        ? "best of three"
                                        : "best of one"}
                                    </strong>
                                    <p>
                                      Server: {event.server}. Schedule:{" "}
                                      {match.scheduled || "to be announced"}.{" "}
                                      {match.winner
                                        ? `Winner: ${event.teams[match.winner - 1]}.`
                                        : "The winner advances once the result is final."}
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {view === "overview" && (
                          <Link className="view-all" href="/matches">
                            View all matches
                          </Link>
                        )}
                      </>
                    )}
                    {view === "overview" && (
                    <div className="overview-about">
                          <div className="section-title">
                            <h2>Event information</h2>
                          </div>
                          <p>
                            A 2v2 VALORANT Skirmish for the Paki Gang Discord.
                            Every registered team plays a single-elimination
                            bracket, with a best-of-three grand final.
                          </p>
                          <ol
                            className="format-strip"
                            style={{ "--n": stages.length }}
                          >
                            {stages.map((name) => (
                              <li key={name}>
                                <span>{name}</span>
                                <strong>
                                  Best of {name === "Grand final" ? 3 : 1}
                                </strong>
                              </li>
                            ))}
                          </ol>
                          <div className="rules-note">
                            <h3>Rules</h3>
                            <p>Everything is allowed.</p>
                          </div>
                        </div>
                      )}
                  </>
                )}
                {view === "teams" && (
                  <>
                  {confirmed === 0 ? (
                      <div className="empty-state">
                        <h3>No teams yet</h3>
                        <p>
                          Teams appear here once they are drawn from the Discord
                          registrations.
                        </p>
                      </div>
                    ) : (
                      <div className="team-grid">
                        {event.teams.map((name, index) =>
                          name ? (
                            <div className="team-card" key={index}>
                              <Team slot={index + 1} />
                              {event.rosters[index].length > 0 ? (
                                <ul className="public-roster">
                                  {event.rosters[index].map(
                                    (player, playerIndex) => (
                                      <li key={player}>
                                        <span className="player-name">
                                          {player}
                                          {playerIndex === PLAYERS && (
                                            <small>Sub</small>
                                          )}
                                        </span>
                                        <Rank rank={ranks[rankKey(player)]} />
                                      </li>
                                    ),
                                  )}
                                </ul>
                              ) : (
                                <p className="roster-empty">
                                  Roster not published yet.
                                </p>
                              )}
                            </div>
                          ) : null,
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
      {view !== "bracket" && (
      <footer className="footer">
        <div className="site-container">
          <Link href="/" className="footer-logo">
            Paki Gang<span> / VALORANT</span>
          </Link>
          <span>Independent community tournament</span>
        </div>
      </footer>
      )}
      <SecretCorner />
      </div>
    </TeamContext.Provider>
  );
}
