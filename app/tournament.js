"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { logout } from "./auth-actions";
import RegistrationDialog from "./registration-dialog";
import useLiveEvent from "./use-live-event";
import { resolveBracket } from "../lib/bracket.mjs";

const TeamContext = createContext([]);
const tabs = ["Overview", "Matches", "Bracket", "Teams", "Rules"];
const stages = ["Quarterfinals", "Semifinals", "Grand final"];
const rules = [
  [
    "Roster & eligibility",
    "Five starting players per team and one optional substitute. Players must be members of the Paki Gang Discord. Final eligibility and roster deadlines will be confirmed by the organizers.",
  ],
  [
    "Tournament format",
    "The proposed format is eight teams in a single-elimination bracket. Quarterfinals and semifinals are best of one. The grand final is best of three.",
  ],
  [
    "Maps & server",
    "The map pool, veto procedure, and server region will be published before check-in. Captains are responsible for sharing match information with their team.",
  ],
  [
    "Check-in & technical issues",
    "Match times and check-in deadlines are to be announced. Contact an organizer immediately if a player disconnects or a lobby has technical issues.",
  ],
  [
    "Competitive integrity",
    "Cheating, account sharing, harassment, and intentional disruption are prohibited. Send match disputes and supporting evidence to an organizer.",
  ],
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

function Team({ slot, compact = false }) {
  const teams = useContext(TeamContext);
  if (slot === null)
    return (
      <span className={`team ${compact ? "compact" : ""} is-bye`}>
        <span className="team-emblem" />
        <span className="team-name">Bye</span>
      </span>
    );
  const numbered = typeof slot === "number";
  const teamName = numbered ? teams[slot - 1] : null;
  return (
    <span className={`team ${compact ? "compact" : ""} ${teamName ? "" : "is-tbd"}`}>
      <span className="team-emblem">{numbered ? seed(slot) : "?"}</span>
      <span className="team-name">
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

// Scores re-mount (and replay their flash) only when a poll changed them.
function Score({ match, index, flash }) {
  const value = match.status === "pending" ? "-" : match.scores[index];
  return (
    <span
      key={flash ? `${value}-${flash}` : "static"}
      className={`score ${flash ? "flash" : ""} ${
        match.winner !== null && match.winner === match.slots[index]
          ? "won"
          : ""
      }`}
    >
      {value}
    </span>
  );
}

function Bracket({ fixtures, flashes }) {
  // Hovering or focusing a team traces its run through the bracket.
  const [traced, setTraced] = useState(null);
  return (
    <div className="bracket-scroll">
      <div className="bracket" data-tracing={traced !== null || undefined}>
        {stages.map((stage, index) => (
          <div className={`bracket-round round-${index}`} key={stage}>
            <div className="round-heading">
              {stage}
              <span>{index === 2 ? "Bo3" : "Bo1"}</span>
            </div>
            <div className="round-matches">
              {fixtures
                .filter((match) => match.stage === stage)
                .map((match) => (
                  <div
                    className={`bracket-match ${match.winner ? "decided" : ""} ${
                      match.status === "live" ? "is-live" : ""
                    }`}
                    key={match.id}
                  >
                    <div className="bracket-match-label">
                      {match.id}
                      <span className={`pill status-${match.status}`}>
                        {match.bye ? "Bye" : match.empty ? "-" : statusLabel(match)}
                      </span>
                    </div>
                    {match.slots.map((slot, scoreIndex) => {
                      const traceable = typeof slot === "number";
                      return (
                        <div
                          className={`bracket-team ${
                            slot !== null && match.winner === slot ? "winner" : ""
                          } ${match.winner && match.winner !== slot ? "loser" : ""} ${
                            traceable && traced === slot ? "traced" : ""
                          }`}
                          key={scoreIndex}
                          tabIndex={traceable ? 0 : undefined}
                          onPointerEnter={() => traceable && setTraced(slot)}
                          onPointerLeave={() => setTraced(null)}
                          onFocus={() => traceable && setTraced(slot)}
                          onBlur={() => setTraced(null)}
                        >
                          <Team slot={slot} compact />
                          <Score
                            match={match}
                            index={scoreIndex}
                            flash={flashes[match.id]}
                          />
                        </div>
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

export default function Home({ event: initialEvent, signedIn, isAdmin }) {
  const { event, connected } = useLiveEvent(initialEvent);
  const fixtures = resolveBracket(event);
  const flashes = useMatchFlashes(fixtures, event.revision);
  const champion = fixtures.find((match) => match.id === "GF").winner;
  const live = fixtures.some((match) => match.status === "live");
  const confirmed = event.teams.filter(Boolean).length;
  const [activeTab, setActiveTab] = useState("Overview");
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [matchFilter, setMatchFilter] = useState("Upcoming");
  const [stage, setStage] = useState("All stages");
  const [expandedMatch, setExpandedMatch] = useState(null);
  function selectTab(tab) {
    setActiveTab(tab);
    setExpandedMatch(null);
  }
  function handleTabKey(event) {
    const index = tabs.indexOf(activeTab);
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % tabs.length
        : event.key === "ArrowLeft"
          ? (index + tabs.length - 1) % tabs.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[next]);
    document.getElementById(`tab-${tabs[next]}`).focus();
  }
  const visibleMatches = fixtures.filter(
    (match) =>
      !match.bye &&
      !match.empty &&
      (matchFilter === "Results"
        ? match.status === "completed"
        : match.status !== "completed") &&
      (activeTab === "Overview" ||
        stage === "All stages" ||
        match.stage === stage),
  );
  const completedIn = (name) =>
    fixtures.filter(
      (match) => match.stage === name && match.status === "completed",
    ).length;
  const progress = [
    ["Teams", `${confirmed} / 8 confirmed`, confirmed === 8],
    ["Quarterfinals", `${completedIn("Quarterfinals")} / 4 played`, completedIn("Quarterfinals") === 4],
    ["Semifinals", `${completedIn("Semifinals")} / 2 played`, completedIn("Semifinals") === 2],
    [
      "Grand final",
      champion ? "Played" : fixtures.at(-1).status === "live" ? "Live now" : "Pending",
      Boolean(champion),
    ],
  ];
  const currentStep = progress.findIndex(([, , done]) => !done);
  return (
    <TeamContext.Provider value={event.teams}>
      <a className="skip-link" href="#event-content">
        Skip to tournament
      </a>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#" aria-label="Paki Gang home">
            <span className="brand-symbol" aria-hidden="true">
              PG
            </span>
            <span className="brand-name">
              Paki Gang
              <small>
                <Flag /> Pakistan VALORANT community
              </small>
            </span>
          </a>
          <nav aria-label="Main navigation">
            <a
              href="#event-content"
              className="active"
              onClick={() => selectTab("Overview")}
            >
              Tournaments
            </a>
            <a href="#event-content" onClick={() => selectTab("Matches")}>
              Matches
            </a>
            <a href="#event-content" onClick={() => selectTab("Teams")}>
              Teams
            </a>
          </nav>
          <div className="header-actions">
            <button
              className="header-register"
              onClick={() => setRegistrationOpen(true)}
            >
              Team registration
            </button>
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
      <main className="site-container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <span>Paki Gang</span>
          <span aria-hidden="true">/</span>
          <span>Tournaments</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{event.title}</span>
        </nav>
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
              <Flag /> Pakistan · VALORANT 5v5 · Season 01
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
                <b>{confirmed}</b>/8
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
            <button
              className="button primary"
              onClick={() => setRegistrationOpen(true)}
            >
              Create team draft
            </button>
          </dl>
        </section>
        <div className="event-tabs-wrap">
          <div
            className="event-tabs"
            role="tablist"
            aria-label="Tournament information"
          >
            {tabs.map((tab) => (
              <button
                key={tab}
                role="tab"
                id={`tab-${tab}`}
                aria-controls="event-content"
                aria-selected={activeTab === tab}
                tabIndex={activeTab === tab ? 0 : -1}
                onClick={() => selectTab(tab)}
                onKeyDown={handleTabKey}
              >
                {tab}
                {tab === "Teams" && <span className="count">{confirmed}</span>}
              </button>
            ))}
            <span
              className={`sync-label ${connected ? "" : "offline"}`}
              role="status"
            >
              <i />
              {connected ? "Live updates" : "Offline, retrying"}
            </span>
          </div>
        </div>
        {champion && (
          <div className="champion-banner">
            <span className="champion-label">Tournament winner</span>
            <strong>{event.teams[champion - 1]}</strong>
          </div>
        )}
        <div className="content-layout">
          <aside className="left-sidebar">
            <div className="sidebar-title">Tournament</div>
            <button
              className="event-selector"
              onClick={() => selectTab("Overview")}
            >
              <span className="event-badge">PG</span>
              <span>
                {event.title}
                <small>Season 01</small>
              </span>
            </button>
            <div className="sidebar-section">
              <div className="sidebar-title">Stages</div>
              <button className="stage-link" onClick={() => selectTab("Bracket")}>
                <span className="stage-dot" />
                Playoffs<span className="tag">SE</span>
              </button>
              <p>7 matches · 8 teams</p>
            </div>
            <div className="sidebar-section">
              <div className="sidebar-title">Progress</div>
              <ol className="event-progress">
                {progress.map(([name, detail, done], index) => (
                  <li
                    key={name}
                    className={
                      done ? "done" : index === currentStep ? "current" : ""
                    }
                  >
                    {name}
                    <span>{detail}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="sidebar-note">
              A community-run event. Not affiliated with Riot Games.
            </div>
          </aside>
          <section
            className="main-panel"
            id="event-content"
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            tabIndex={0}
          >
            <div className="panel-enter" key={activeTab}>
              {(activeTab === "Overview" || activeTab === "Matches") && (
                <>
                  <div className="section-title">
                    <h2>
                      {activeTab === "Overview" ? "Match schedule" : "Matches"}
                    </h2>
                  </div>
                  <div className="match-toolbar">
                    <div className="filter-buttons" aria-label="Match status">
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
                    {activeTab === "Matches" ? (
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
                        {visibleMatches.map((match) => {
                          const open = expandedMatch === match.id;
                          return (
                            <div
                              className={`match-entry ${flashes[match.id] ? "changed" : ""}`}
                              key={`${match.id}-${flashes[match.id] || 0}`}
                            >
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
                      {activeTab === "Overview" && (
                        <button
                          className="view-all"
                          onClick={() => {
                            setStage("All stages");
                            selectTab("Matches");
                          }}
                        >
                          View all matches
                        </button>
                      )}
                    </>
                  )}
                  {activeTab === "Overview" && (
                    <div className="overview-about">
                      <div className="section-title">
                        <h2>Event information</h2>
                      </div>
                      <p>
                        A five-versus-five VALORANT tournament for the Paki
                        Gang Discord community. Eight teams compete in a
                        single-elimination bracket, with a best-of-three grand
                        final.
                      </p>
                      <ol className="format-strip">
                        <li>
                          <span>Quarterfinals</span>
                          <strong>Best of 1</strong>
                        </li>
                        <li>
                          <span>Semifinals</span>
                          <strong>Best of 1</strong>
                        </li>
                        <li>
                          <span>Grand final</span>
                          <strong>Best of 3</strong>
                        </li>
                      </ol>
                    </div>
                  )}
                </>
              )}
              {activeTab === "Bracket" && (
                <>
                  <div className="section-title">
                    <h2>Playoff bracket</h2>
                    <span>Hover a team to trace its run</span>
                  </div>
                  <Bracket fixtures={fixtures} flashes={flashes} />
                </>
              )}
              {activeTab === "Teams" && (
                <>
                  <div className="section-title">
                    <h2>Participating teams</h2>
                    <span>{confirmed} of 8 confirmed</span>
                  </div>
                  <div className="team-grid">
                    {Array.from({ length: 8 }, (_, index) => (
                      <div
                        className={`team-card ${event.teams[index] ? "" : "open"}`}
                        key={index}
                      >
                        <Team slot={index + 1} />
                        {event.rosters[index].length > 0 ? (
                          <ul className="public-roster">
                            {event.rosters[index].map((player, playerIndex) => (
                              <li key={player}>
                                {player}
                                {playerIndex === 5 && <small>Sub</small>}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="roster-empty">
                            {event.teams[index]
                              ? "Roster not published yet."
                              : "Open slot"}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
              {activeTab === "Rules" && (
                <>
                  <div className="section-title">
                    <h2>Tournament rules</h2>
                    <span>Draft, may change before registration opens</span>
                  </div>
                  <div className="rules-list">
                    {rules.map(([title, description], index) => (
                      <details key={title} open={index === 0}>
                        <summary>{title}</summary>
                        <p>{description}</p>
                      </details>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
          <aside className="right-sidebar">
            <section className="info-box">
              <div className="box-title">Organizer notice</div>
              <h3>{event.announcementTitle}</h3>
              <p>{event.announcement}</p>
            </section>
            <section className="info-box registration-box">
              <div className="box-title">Team registration</div>
              <h3>Prepare your roster</h3>
              <p>
                Save your team name, captain, and five players as a draft on
                this device.
              </p>
              <button
                className="button secondary"
                onClick={() => setRegistrationOpen(true)}
              >
                Create a draft
              </button>
              <small>
                Drafts stay in this browser. They are not sent to organizers.
              </small>
            </section>
            <dl className="quick-info">
              <dt>Game</dt>
              <dd>VALORANT</dd>
              <dt>Type</dt>
              <dd>Community, online</dd>
              <dt>Organizer</dt>
              <dd>Paki Gang</dd>
            </dl>
          </aside>
        </div>
      </main>
      <footer className="footer">
        <div className="site-container">
          <a href="#" className="footer-logo">
            Paki Gang<span> / VALORANT</span>
          </a>
          <span>Independent community tournament</span>
          <a href="#event-content" onClick={() => selectTab("Rules")}>
            Tournament rules
          </a>
        </div>
      </footer>
      {registrationOpen && (
        <RegistrationDialog onClose={() => setRegistrationOpen(false)} />
      )}
    </TeamContext.Provider>
  );
}
