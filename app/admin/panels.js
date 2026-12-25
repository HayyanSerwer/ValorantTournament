"use client";
import { useEffect, useRef, useState } from "react";
import { fixturesOf, resolveBracket, updateMatch } from "../../lib/bracket.mjs";
import { PLAYERS, ROSTER_MAX } from "../../lib/format.mjs";
import { clearedResults, saveTeam } from "../../lib/admin-ops.mjs";
import { discordResultMessage } from "../../lib/discord-result.mjs";
import { validateEvent } from "../../lib/event-schema.mjs";
import MatchChannel from "./match-channel";
import styles from "./admin.module.css";

export const matchName = (id) => (id === "GF" ? "Final" : id);
export const statusLabel = {
  pending: "Upcoming",
  live: "Live",
  completed: "Final",
};
const cx = (...names) => names.filter(Boolean).join(" ");
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function useReportDirty(dirty, onDirty) {
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
}

function Head({ title, meta, onClose }) {
  return (
    <div className={styles.panelHead}>
      <div>
        <h2>{title}</h2>
        {meta && <p>{meta}</p>}
      </div>
      {onClose && (
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close and show event details"
        >
          ×
        </button>
      )}
    </div>
  );
}

function Footer({ dirty, saving, error, cleared, label, onRevert, children }) {
  return (
    <div className={styles.panelFoot}>
      {dirty && error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      {dirty && !error && cleared.length > 0 && (
        <p className={styles.impact}>
          Saving clears later results: {cleared.map(matchName).join(", ")}.
        </p>
      )}
      <div className={styles.actions}>
        {children}
        {dirty && (
          <button
            type="button"
            className={styles.ghost}
            onClick={onRevert}
            disabled={saving}
          >
            Revert
          </button>
        )}
        <button
          type="submit"
          className={cleared.length ? styles.danger : styles.primary}
          disabled={!dirty || Boolean(error) || saving}
        >
          {saving
            ? "Saving…"
            : cleared.length && dirty
              ? `Clear ${cleared.length} & save`
              : label}
        </button>
      </div>
    </div>
  );
}

function DiscordResult({ message }) {
  const preview = useRef(null);
  const [feedback, setFeedback] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback("Copied!");
    } catch {
      setFeedback("Couldn’t copy automatically. Copy the selected text manually.");
      preview.current?.focus();
      preview.current?.select();
    }
  }

  return (
    <div className={styles.discordResult}>
      <label className={styles.field}>
        <span>Discord announcement</span>
        <textarea ref={preview} readOnly rows={4} value={message} />
      </label>
      <div className={styles.actions}>
        <span className={cx(styles.push, styles.copyFeedback)} role="status">
          {feedback}
        </span>
        <button type="button" className={styles.ghost} onClick={copy}>
          Copy for Discord
        </button>
      </div>
    </div>
  );
}

export function MatchPanel({ event, id, saving, onDirty, onSave, onClose }) {
  const match = resolveBracket(event).find((item) => item.id === id);
  const initial = {
    status: match.status,
    scores: match.scores,
    scheduled: match.scheduled,
  };
  const [draft, setDraft] = useState(initial);
  const target = match.format === "BO3" ? 2 : 1;
  const dirty = !sameJson(draft, initial);
  const discordMessage =
    draft.status === initial.status && sameJson(draft.scores, initial.scores)
      ? discordResultMessage(event, match)
      : null;
  useReportDirty(dirty, onDirty);

  const name = (slot) =>
    typeof slot === "number"
      ? event.teams[slot - 1]
      : slot === null
        ? "Bye"
        : `Winner ${matchName(slot.split(" ")[0])}`;
  let error = null;
  let cleared = [];
  try {
    cleared = clearedResults(event, updateMatch(event, id, draft), id);
  } catch (problem) {
    error = problem.message;
  }

  function setScore(side, value) {
    const scores = [...draft.scores];
    scores[side] = Math.max(0, Math.min(target, value));
    let status = draft.status;
    if (Math.max(...scores) === target && scores[0] !== scores[1])
      status = "completed";
    else if (scores.some(Boolean)) status = "live";
    else if (status === "completed") status = "live";
    setDraft({ ...draft, scores, status });
  }
  const results =
    target === 1
      ? [
          [1, 0],
          [0, 1],
        ]
      : [
          [2, 0],
          [2, 1],
          [1, 2],
          [0, 2],
        ];
  const source = fixturesOf(event).find((item) => item.id === id).sources;
  const waiting = match.bye
    ? `Bye: ${name(match.winner)} advances automatically.`
    : match.empty
      ? "No teams in this match."
      : typeof source[0] === "number"
        ? `Needs teams in seeds ${source[0]} and ${source[1]}.`
        : `Opens when ${source.map(matchName).join(" and ")} are final.`;

  return (
    <form
      className={styles.panelBody}
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          kind: "match",
          matchId: id,
          status: draft.status,
          score0: draft.scores[0],
          score1: draft.scores[1],
          scheduled: draft.scheduled,
        });
      }}
    >
      <Head
        title={`${matchName(id)} · ${match.stage}`}
        meta={`${match.format} · first to ${target} map${target > 1 ? "s" : ""}`}
        onClose={onClose}
      />
      {!match.ready && <p className={styles.note}>{waiting}</p>}
      <div className={styles.scoreboard}>
        {match.slots.map((slot, side) => (
          <div className={styles.scoreRow} key={side}>
            <span className={cx(styles.teamText, !match.ready && styles.tbd)}>
              {name(slot) || `Seed ${slot}`}
            </span>
            <div className={styles.stepper}>
              <button
                type="button"
                aria-label={`Decrease ${name(slot)} maps`}
                disabled={!match.ready || draft.scores[side] === 0}
                onClick={() => setScore(side, draft.scores[side] - 1)}
              >
                −
              </button>
              <output aria-label={`${name(slot)} maps won`}>
                {draft.scores[side]}
              </output>
              <button
                type="button"
                aria-label={`Increase ${name(slot)} maps`}
                disabled={!match.ready || draft.scores[side] === target}
                onClick={() => setScore(side, draft.scores[side] + 1)}
              >
                +
              </button>
            </div>
          </div>
        ))}
      </div>
      {match.ready && (
        <div className={styles.quick} aria-label="Final result shortcuts">
          {results.map((scores) => {
            const winner = name(match.slots[scores[0] > scores[1] ? 0 : 1]);
            const on =
              draft.status === "completed" && sameJson(draft.scores, scores);
            return (
              <button
                type="button"
                key={scores.join()}
                aria-pressed={on}
                title={`${winner} wins ${Math.max(...scores)}–${Math.min(...scores)}`}
                onClick={() =>
                  setDraft({ ...draft, status: "completed", scores })
                }
              >
                {target === 1 ? `${winner} wins` : scores.join("–")}
              </button>
            );
          })}
        </div>
      )}
      <fieldset className={styles.segmented}>
        <legend>Status</legend>
        {Object.entries(statusLabel).map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="status"
              value={value}
              checked={draft.status === value}
              disabled={value !== "pending" && !match.ready}
              onChange={() =>
                setDraft({
                  ...draft,
                  status: value,
                  scores: value === "pending" ? [0, 0] : draft.scores,
                })
              }
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <label className={styles.field}>
        <span>Time (with timezone)</span>
        <input
          value={draft.scheduled}
          maxLength={80}
          placeholder="Sat 20 Dec, 19:00 CET"
          onChange={(e) => setDraft({ ...draft, scheduled: e.target.value })}
        />
      </label>
      <Footer
        dirty={dirty}
        saving={saving}
        error={error}
        cleared={cleared}
        label="Save match"
        onRevert={() => setDraft(initial)}
      />
      {discordMessage && (
        <DiscordResult key={discordMessage} message={discordMessage} />
      )}
      <MatchChannel id={id} revision={event.revision} ready={match.ready} blocked={saving} />
    </form>
  );
}

export function TeamPanel({ event, slot, saving, onDirty, onSave, onClose }) {
  const initial = { name: event.teams[slot], members: event.rosters[slot] };
  const [draft, setDraft] = useState(initial);
  const [entry, setEntry] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const dirty = !sameJson(draft, initial);
  useReportDirty(dirty, onDirty);
  const fixture = fixturesOf(event).find((item) =>
    item.sources.includes(slot + 1),
  );
  const opponentSlot = fixture.sources.find((item) => item !== slot + 1);
  const opponent = event.teams[opponentSlot - 1] || `seed ${opponentSlot}`;

  let error = null;
  let cleared = [];
  try {
    const next = validateEvent(
      saveTeam(event, slot, draft.name, draft.members),
    );
    cleared = clearedResults(event, next);
  } catch (problem) {
    error = problem.message;
  }
  let removeCleared = [];
  try {
    removeCleared = clearedResults(event, saveTeam(event, slot, "", []));
  } catch {}

  function addMembers(text) {
    const names = text
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (!names.length) return;
    setDraft({
      ...draft,
      members: [...draft.members, ...names].slice(0, ROSTER_MAX),
    });
    setEntry("");
  }
  const full = draft.members.length >= ROSTER_MAX;

  return (
    <form
      className={styles.panelBody}
      onSubmit={(e) => {
        e.preventDefault();
        if (entry.trim()) return addMembers(entry);
        onSave({
          kind: "team",
          slot,
          name: draft.name,
          roster: draft.members.join("\n"),
        });
      }}
    >
      <Head
        title={event.teams[slot] || `Add team · seed ${slot + 1}`}
        meta={`Seed ${slot + 1} · ${fixture.id} vs ${opponent}`}
        onClose={onClose}
      />
      <label className={styles.field}>
        <span>Team name</span>
        <input
          value={draft.name}
          maxLength={40}
          required
          autoFocus={!event.teams[slot]}
          placeholder="Team name"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <div className={styles.membersHead}>
        <span>Members</span>
        <small>
          {Math.min(draft.members.length, 5)}/5 starters ·{" "}
          {draft.members.length > 5 ? 1 : 0}/1 sub
        </small>
      </div>
      <ol className={styles.members}>
        {draft.members.map((member, index) => (
          <li key={index}>
            <span className={styles.role}>{index < PLAYERS ? index + 1 : "Sub"}</span>
            <input
              value={member}
              maxLength={80}
              aria-label={index < PLAYERS ? `Player ${index + 1}` : "Substitute"}
              onChange={(e) => {
                const members = [...draft.members];
                members[index] = e.target.value;
                setDraft({ ...draft, members });
              }}
            />
            <button
              type="button"
              className={styles.remove}
              aria-label={`Remove ${member || "member"}`}
              onClick={() =>
                setDraft({
                  ...draft,
                  members: draft.members.filter((_, i) => i !== index),
                })
              }
            >
              ×
            </button>
          </li>
        ))}
      </ol>
      {!full && (
        <div className={styles.addMember}>
          <input
            value={entry}
            maxLength={400}
            disabled={!draft.name.trim()}
            placeholder={
              draft.name.trim()
                ? draft.members.length >= PLAYERS
                  ? "Substitute Riot ID"
                  : "Riot ID, e.g. Player#TAG"
                : "Name the team first"
            }
            aria-label="Add member"
            onChange={(e) => setEntry(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (text.includes("\n")) {
                e.preventDefault();
                addMembers(text);
              }
            }}
          />
          <button
            type="button"
            className={styles.ghost}
            disabled={!entry.trim()}
            onClick={() => addMembers(entry)}
          >
            Add
          </button>
        </div>
      )}
      {confirmRemove ? (
        <div
          className={styles.confirm}
          role="alertdialog"
          aria-label="Remove team"
        >
          <p>
            Remove {event.teams[slot]} and its {event.rosters[slot].length}{" "}
            member{event.rosters[slot].length === 1 ? "" : "s"}?
            {removeCleared.length > 0 &&
              ` This clears ${removeCleared.map(matchName).join(", ")}.`}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.ghost}
              onClick={() => setConfirmRemove(false)}
            >
              Keep
            </button>
            <button
              type="button"
              className={styles.danger}
              disabled={saving}
              onClick={() =>
                onSave({ kind: "team", slot, name: "", roster: "" })
              }
            >
              Remove team
            </button>
          </div>
        </div>
      ) : (
        <Footer
          dirty={dirty}
          saving={saving}
          error={error}
          cleared={cleared}
          label={event.teams[slot] ? "Save team" : "Add team"}
          onRevert={() => setDraft(initial)}
        >
          {event.teams[slot] && !dirty && (
            <button
              type="button"
              className={cx(styles.ghost, styles.push)}
              onClick={() => setConfirmRemove(true)}
            >
              Remove team
            </button>
          )}
        </Footer>
      )}
    </form>
  );
}

const detailFields = [
  ["title", "Event name", 60],
  ["dates", "Dates", 100],
  ["server", "Server", 60],
  ["prize", "Prize pool", 80],
];
// Still stored (the schema requires them) but no longer shown publicly.
const hiddenFields = ["announcementTitle", "announcement"];

export function DetailsPanel({ event, saving, onDirty, onSave }) {
  const initial = Object.fromEntries(
    [...detailFields.map(([key]) => key), ...hiddenFields].map((key) => [
      key,
      event[key],
    ]),
  );
  const [draft, setDraft] = useState(initial);
  const dirty = !sameJson(draft, initial);
  useReportDirty(dirty, onDirty);
  const empty = Object.values(draft).some((value) => !value.trim());
  return (
    <form
      className={styles.panelBody}
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ kind: "details", ...draft });
      }}
    >
      <Head title="Event details" meta="Shown on the public overview." />
      <div className={styles.fieldGrid}>
        {detailFields.map(([key, label, max]) => (
          <label
            className={styles.field}
            key={key}
          >
            <span>{label}</span>
            <input
              value={draft[key]}
              maxLength={max}
              required
              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <Footer
        dirty={dirty}
        saving={saving}
        error={empty ? "Fill in every field." : null}
        cleared={[]}
        label="Save details"
        onRevert={() => setDraft(initial)}
      />
    </form>
  );
}
