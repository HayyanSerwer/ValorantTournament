"use client";

import { createContext, useContext, useState } from "react";
import Link from "next/link";
import { logout } from "./auth-actions";
const TeamContext = createContext([]);
import RegistrationDialog from "./registration-dialog";

const tabs = ["Overview", "Matches", "Bracket", "Teams", "Rules"];
const fixtures = [
  { id: "QF1", stage: "Quarterfinals", slots: [1, 2], format: "BO1" },
  { id: "QF2", stage: "Quarterfinals", slots: [3, 4], format: "BO1" },
  { id: "QF3", stage: "Quarterfinals", slots: [5, 6], format: "BO1" },
  { id: "QF4", stage: "Quarterfinals", slots: [7, 8], format: "BO1" },
  {
    id: "SF1",
    stage: "Semifinals",
    slots: ["QF1 winner", "QF2 winner"],
    format: "BO1",
  },
  {
    id: "SF2",
    stage: "Semifinals",
    slots: ["QF3 winner", "QF4 winner"],
    format: "BO1",
  },
  {
    id: "GF",
    stage: "Grand final",
    slots: ["SF1 winner", "SF2 winner"],
    format: "BO3",
  },
];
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
function Team({ slot, compact = false }) {
  const numbered = typeof slot === "number";
  const teams = useContext(TeamContext);
  const teamName = numbered ? teams[slot - 1] : null;
  return (
    <span className={`team ${compact ? "compact" : ""}`}>
      <span className="team-emblem">
        {numbered ? String(slot).padStart(2, "0") : "?"}
      </span>
      <span>
        {teamName ||
          (numbered ? `Team ${String(slot).padStart(2, "0")}` : slot)}
        {!compact && (
          <small>
            {teamName
              ? "Confirmed team"
              : numbered
                ? "Awaiting roster"
                : "To be determined"}
          </small>
        )}
      </span>
    </span>
  );
}
function Bracket() {
  return (
    <div className="bracket-scroll">
      <div className="bracket">
        {["Quarterfinals", "Semifinals", "Grand final"].map((stage, index) => (
          <div className={`bracket-round round-${index}`} key={stage}>
            <div className="round-heading">
              {stage}
              <span>{index === 2 ? "BO3" : "BO1"}</span>
            </div>
            <div className="round-matches">
              {fixtures
                .filter((match) => match.stage === stage)
                .map((match) => (
                  <div className="bracket-match" key={match.id}>
                    <div className="bracket-match-label">
                      {match.id}
                      <span>Unscheduled</span>
                    </div>
                    {match.slots.map((slot) => (
                      <div className="bracket-team" key={slot}>
                        <Team slot={slot} compact />
                        <span>—</span>
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
export default function Home({ event, signedIn, isAdmin }) {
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
      (activeTab !== "Overview" || match.stage === "Quarterfinals") &&
      (activeTab === "Overview" ||
        stage === "All stages" ||
        match.stage === stage),
  );
  return (
    <TeamContext.Provider value={event.teams}>
      <a className="skip-link" href="#event-content">
        Skip to tournament
      </a>
      <div className="account-bar">
        <div className="site-container">
          {isAdmin && <Link href="/admin">Admin dashboard ↗</Link>}
          {signedIn ? (
            <form action={logout}>
              <button>Sign out</button>
            </form>
          ) : (
            <Link href="/signin">Sign in</Link>
          )}
        </div>
      </div>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#" aria-label="Paki Gang home">
            <span className="brand-symbol" aria-hidden="true">
              PG
              <span />
            </span>
            <span>
              PAKI GANG<small>VALORANT COMMUNITY</small>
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
          <button
            className="header-register"
            onClick={() => setRegistrationOpen(true)}
          >
            Team registration <span>↗</span>
          </button>
        </div>
      </header>
      <main className="site-container">
        <div className="breadcrumb">
          <span>PAKI GANG</span>
          <span>/</span>
          <span>TOURNAMENTS</span>
          <span>/</span> {event.title.toUpperCase()}
        </div>
        <section className="event-hero" aria-labelledby="event-title">
          <div className="hero-art" aria-hidden="true">
            <div className="hero-slash" />
            <span>01</span>
            <div className="hero-cross">+</div>
          </div>
          <div className="event-hero-content">
            <div className="event-kicker">
              <span className="red-line" /> COMMUNITY TOURNAMENT{" "}
              <span className="season">SEASON 01</span>
            </div>
            <h1 id="event-title">
              {event.title}
              <span className="title-dot">.</span>
            </h1>
            <p>Paki Gang / VALORANT / 5v5</p>
            <div className="hero-bottom">
              <span className="status">
                <i /> ANNOUNCEMENT PENDING
              </span>
              <span className="hero-date">{event.dates}</span>
            </div>
          </div>
          <div className="hero-corner">PG / CC—01</div>
        </section>
        <div className="event-meta">
          <div>
            <span>ORGANIZER</span>
            <strong>Paki Gang</strong>
          </div>
          <div>
            <span>FORMAT</span>
            <strong>Single elimination</strong>
          </div>
          <div>
            <span>TEAMS</span>
            <strong>8 slots</strong>
          </div>
          <div>
            <span>SERVER</span>
            <strong>{event.server}</strong>
          </div>
          <div>
            <span>PRIZE POOL</span>
            <strong>{event.prize}</strong>
          </div>
          <button
            className="button primary"
            onClick={() => setRegistrationOpen(true)}
          >
            Create team draft <span>↗</span>
          </button>
        </div>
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
              {tab === "Teams" && <span>8</span>}
            </button>
          ))}
          <span className="preview-label">PREVIEW EVENT</span>
        </div>
        <div className="content-layout">
          <aside className="left-sidebar">
            <div className="sidebar-title">TOURNAMENT</div>
            <button
              className="event-selector"
              onClick={() => selectTab("Overview")}
            >
              <span className="event-badge">PG</span>
              <span>
                {event.title}
                <small>Season 01</small>
              </span>
              <span className="selector-arrow">›</span>
            </button>
            <div className="sidebar-section">
              <div className="sidebar-title">STAGES</div>
              <button
                className="stage-link"
                onClick={() => {
                  selectTab("Bracket");
                }}
              >
                <span className="stage-dot" />
                Playoffs<span>SE</span>
              </button>
              <p>
                Single elimination
                <br />7 matches · 8 teams
              </p>
            </div>
            <div className="sidebar-section">
              <div className="sidebar-title">EVENT STATUS</div>
              <ol className="event-progress">
                <li className="current">
                  Announcement<span>Details being finalized</span>
                </li>
                <li>
                  Team registration<span>Not open yet</span>
                </li>
                <li>
                  Playoffs<span>Schedule pending</span>
                </li>
                <li>
                  Grand final<span>Schedule pending</span>
                </li>
              </ol>
            </div>
            <div className="sidebar-note">
              A community-run event.
              <br />
              Not affiliated with Riot Games.
            </div>
          </aside>
          <section
            className="main-panel"
            id="event-content"
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            tabIndex={0}
          >
            {(activeTab === "Overview" || activeTab === "Matches") && (
              <TeamContext.Provider value={event.teams}>
                <div className="section-title">
                  <h2>
                    {activeTab === "Overview" ? "Match schedule" : "Matches"}
                  </h2>
                  <span>
                    {activeTab === "Overview"
                      ? "PLAYOFFS"
                      : "7 PLANNED MATCHES"}
                  </span>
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
                      <option>Quarterfinals</option>
                      <option>Semifinals</option>
                      <option>Grand final</option>
                    </select>
                  ) : (
                    <span className="toolbar-note">Times pending</span>
                  )}
                </div>
                {matchFilter === "Results" ? (
                  <div className="empty-state">
                    <span>—</span>
                    <h3>No results yet</h3>
                    <p>
                      Completed matches will appear here once the event begins.
                    </p>
                  </div>
                ) : (
                  <TeamContext.Provider value={event.teams}>
                    <div className="schedule-heading">
                      <span>DATE TO BE ANNOUNCED</span>
                      <span>{visibleMatches.length} MATCHES</span>
                    </div>
                    <div className="match-list">
                      {visibleMatches.map((match) => (
                        <div className="match-entry" key={match.id}>
                          <button
                            className="match-row"
                            aria-expanded={expandedMatch === match.id}
                            aria-controls={`detail-${match.id}`}
                            onClick={() =>
                              setExpandedMatch(
                                expandedMatch === match.id ? null : match.id,
                              )
                            }
                          >
                            <span className="match-time">
                              TBA<small>{match.format}</small>
                            </span>
                            <span className="match-teams">
                              <Team slot={match.slots[0]} compact />
                              <Team slot={match.slots[1]} compact />
                            </span>
                            <span className="match-scores">
                              —<br />—
                            </span>
                            <span className="match-stage">
                              {match.stage}
                              <small>{event.title}</small>
                            </span>
                            <span className="match-state">UPCOMING</span>
                            <span className="expand-icon">
                              {expandedMatch === match.id ? "−" : "+"}
                            </span>
                          </button>
                          {expandedMatch === match.id && (
                            <div
                              className="match-detail"
                              id={`detail-${match.id}`}
                            >
                              <strong>
                                {match.id} ·{" "}
                                {match.format === "BO3"
                                  ? "Best of three"
                                  : "Best of one"}
                              </strong>
                              <p>
                                Time, map picks, and server will be published
                                after the teams are confirmed. These are
                                placeholder bracket slots, not seeded teams.
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    {activeTab === "Overview" && (
                      <button
                        className="view-all"
                        onClick={() => {
                          setStage("All stages");
                          selectTab("Matches");
                        }}
                      >
                        View all matches <span>→</span>
                      </button>
                    )}
                  </TeamContext.Provider>
                )}
                {activeTab === "Overview" && (
                  <div className="overview-about">
                    <div className="section-title">
                      <h2>Event information</h2>
                      <span>01</span>
                    </div>
                    <p>
                      A five-versus-five VALORANT tournament for the Paki Gang
                      Discord community. Eight teams compete in a
                      single-elimination bracket, with a best-of-three grand
                      final.
                    </p>
                    <div className="format-strip">
                      <div>
                        <span>QUARTERFINALS</span>
                        <strong>Best of 1</strong>
                      </div>
                      <span>→</span>
                      <div>
                        <span>SEMIFINALS</span>
                        <strong>Best of 1</strong>
                      </div>
                      <span>→</span>
                      <div>
                        <span>GRAND FINAL</span>
                        <strong>Best of 3</strong>
                      </div>
                    </div>
                    <p className="content-note">
                      Proposed format. Dates, server region, and final rules are
                      awaiting organizer confirmation.
                    </p>
                  </div>
                )}
              </TeamContext.Provider>
            )}
            {activeTab === "Bracket" && (
              <TeamContext.Provider value={event.teams}>
                <div className="section-title">
                  <h2>Playoff bracket</h2>
                  <span>SINGLE ELIMINATION</span>
                </div>
                <div className="panel-notice">
                  Proposed bracket · Team slots are placeholders. Seeding is not
                  confirmed.
                </div>
                <Bracket />
              </TeamContext.Provider>
            )}
            {activeTab === "Teams" && (
              <TeamContext.Provider value={event.teams}>
                <div className="section-title">
                  <h2>Participating teams</h2>
                  <span>
                    {event.teams.filter(Boolean).length} / 8 CONFIRMED
                  </span>
                </div>
                <div className="panel-notice">
                  Rosters will be published after registration is confirmed.
                </div>
                <div className="team-grid">
                  {Array.from({ length: 8 }, (_, index) => (
                    <div className="team-card" key={index}>
                      <Team slot={index + 1} />
                      <span className="slot-label">
                        {event.teams[index] ? "CONFIRMED" : "OPEN SLOT"}
                      </span>
                    </div>
                  ))}
                </div>
              </TeamContext.Provider>
            )}
            {activeTab === "Rules" && (
              <TeamContext.Provider value={event.teams}>
                <div className="section-title">
                  <h2>Tournament rules</h2>
                  <span>DRAFT</span>
                </div>
                <div className="panel-notice">
                  These rules are proposed and may change before registration
                  opens.
                </div>
                <div className="rules-list">
                  {rules.map(([title, description], index) => (
                    <details key={title} open={index === 0}>
                      <summary>
                        <span>0{index + 1}</span>
                        {title}
                      </summary>
                      <p>{description}</p>
                    </details>
                  ))}
                </div>
              </TeamContext.Provider>
            )}
          </section>
          <aside className="right-sidebar">
            <section className="info-box">
              <div className="box-title">
                <span className="red-line" /> EVENT UPDATES
              </div>
              <span className="update-category">ORGANIZER NOTICE</span>
              <h3>{event.announcementTitle}</h3>
              <p>{event.announcement}</p>
              <div className="update-footer">
                {event.title}
                <span>PG</span>
              </div>
            </section>
            <section className="info-box registration-box">
              <div className="box-title">TEAM REGISTRATION</div>
              <h3>Prepare your roster.</h3>
              <p>
                Save your team name, captain, and five players as a draft on
                this device.
              </p>
              <button
                className="button secondary"
                onClick={() => setRegistrationOpen(true)}
              >
                Create a draft <span>+</span>
              </button>
              <small>
                Drafts are private to this browser. They are not submitted to
                organizers.
              </small>
            </section>
            <div className="quick-info">
              <span>COMPETITION</span>
              <strong>VALORANT</strong>
              <span>EVENT TYPE</span>
              <strong>Community / Online</strong>
              <span>ENTRY</span>
              <strong>Details pending</strong>
            </div>
          </aside>
        </div>
      </main>
      <footer className="footer">
        <div className="site-container">
          <a href="#" className="footer-logo">
            PAKI GANG<span> / VALORANT</span>
          </a>
          <span>Independent community tournament</span>
          <a href="#event-content" onClick={() => selectTab("Rules")}>
            Tournament rules ↗
          </a>
        </div>
      </footer>
      {registrationOpen && (
        <RegistrationDialog onClose={() => setRegistrationOpen(false)} />
      )}
    </TeamContext.Provider>
  );
}
