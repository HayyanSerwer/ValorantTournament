"use client";
import { useState, useTransition } from "react";
import { fetchDiscordTeams } from "./actions";
import { MAX_SIZE, sizeFor } from "../../lib/bracket.mjs";
import styles from "./admin.module.css";

const cx = (...names) => names.filter(Boolean).join(" ");
const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

export default function DiscordPanel({ event, drawing, onDraw, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [names, setNames] = useState({});
  const [loading, startLoading] = useTransition();

  function load() {
    setError("");
    startLoading(async () => {
      let result;
      try {
        result = await fetchDiscordTeams();
      } catch {
        result = { error: "Could not reach the server. Try again." };
      }
      if (result.error) return setError(result.error);
      setData(result);
      setNames({});
      // Default: every readable entry, in posting order.
      setSelected(
        new Set(
          result.teams
            .filter((team) => team.name)
            .slice(0, MAX_SIZE)
            .map((team) => team.id),
        ),
      );
    });
  }

  const seatsFor = (count) =>
    count > 0 && count <= MAX_SIZE ? sizeFor(count) : 0;
  const nameOf = (team) => (names[team.id] ?? team.name).trim();
  const chosen = data ? data.teams.filter((team) => selected.has(team.id)) : [];
  const seats = seatsFor(chosen.length);
  const lower = chosen.map((team) => nameOf(team).toLowerCase());
  let problem = "";
  if (!chosen.length) problem = "Select at least one team.";
  else if (chosen.length > MAX_SIZE)
    problem = `The bracket holds at most ${MAX_SIZE} teams.`;
  else if (lower.some((name) => !name))
    problem = "Every selected team needs a name.";
  else if (new Set(lower).size !== lower.length)
    problem = "Selected team names must be unique.";
  const inBracket = new Set(
    event.teams.filter(Boolean).map((n) => n.toLowerCase()),
  );

  function toggle(id) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  return (
    <div className={styles.panelBody}>
      <div className={styles.panelHead}>
        <div>
          <h2>Import from Discord</h2>
          <p>
            {data
              ? `${data.channel} · ${data.teams.length} with ✅ · ${data.unapproved} without`
              : "Reads posts with a ✅ reaction from the registration channel."}
          </p>
        </div>
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close and show event details"
        >
          ×
        </button>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={data ? styles.ghost : styles.primary}
          disabled={loading}
          onClick={load}
        >
          {loading
            ? "Reading channel…"
            : data
              ? "Refresh"
              : "Fetch registrations"}
        </button>
      </div>
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}

      {data && (
        <>
          {!data.approverMode && (
            <p className={styles.note}>
              Any ✅ reaction counts. To count only organizers&apos; ticks, set
              DISCORD_APPROVER_IDS on the server.
            </p>
          )}
          {data.truncated && (
            <p className={styles.note}>
              Only the latest {data.scanned} messages were read.
            </p>
          )}
          {data.teams.length === 0 ? (
            <p className={styles.note}>No approved registrations yet.</p>
          ) : (
            <>
            <ul className={styles.imports}>
              {data.teams.map((team) => {
                const on = selected.has(team.id);
                return (
                  <li key={team.id} className={cx(!on && styles.off)}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && selected.size >= MAX_SIZE}
                      aria-label={`Include ${nameOf(team) || "this team"}`}
                      onChange={() => toggle(team.id)}
                    />
                    <div>
                      <input
                        className={styles.importName}
                        value={names[team.id] ?? team.name}
                        maxLength={40}
                        placeholder="Team name"
                        aria-label="Team name"
                        onChange={(e) =>
                          setNames({ ...names, [team.id]: e.target.value })
                        }
                      />
                      <p className={styles.players}>
                        {team.players.length
                          ? team.players.join(", ")
                          : "No Riot IDs"}
                      </p>
                      <p className={styles.meta}>
                        {team.author} · {when(team.postedAt)}
                        {team.url && (
                          <>
                            {" · "}
                            <a href={team.url} target="_blank" rel="noreferrer">
                              Open post
                            </a>
                          </>
                        )}
                        {inBracket.has(nameOf(team).toLowerCase()) &&
                          " · in bracket"}
                      </p>
                      {team.issues.length > 0 && (
                        <p className={styles.issue}>
                          {team.issues.join(" · ")}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            </>
          )}
          <div className={styles.panelFoot}>
            {problem && chosen.length > 0 && (
              <p className={styles.fieldError}>{problem}</p>
            )}
            <div className={styles.actions}>
              <span className={styles.push}>
                {chosen.length} selected
                {seats
                  ? `, ${seats}-seed bracket${
                      seats > chosen.length
                        ? `, ${seats - chosen.length} bye${seats - chosen.length > 1 ? "s" : ""}`
                        : ""
                    }`
                  : ""}
              </span>
              <button
                type="button"
                className={styles.primary}
                disabled={Boolean(problem) || drawing}
                onClick={() =>
                  onDraw(
                    chosen.map((team) => ({
                      name: nameOf(team),
                      roster: team.players,
                    })),
                  )
                }
              >
                Random draw
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
