"use client";
import { useEffect, useState } from "react";
import {
  MAX_SIZE,
  MIN_SIZE,
  resolveBracket,
  stagesFor,
} from "../../lib/bracket.mjs";
import { PLAYERS } from "../../lib/format.mjs";
import { matchName, statusLabel } from "./panels";
import styles from "./admin.module.css";

const cx = (...names) => names.filter(Boolean).join(" ");
const sizes = [];
for (let n = MIN_SIZE; n <= MAX_SIZE; n *= 2) sizes.push(n);

function Status({ match }) {
  if (match.bye || match.empty)
    return <span className={styles.badge}>{match.bye ? "Bye" : "-"}</span>;
  return (
    <span className={cx(styles.badge, styles[`badge_${match.status}`])}>
      {statusLabel[match.status]}
    </span>
  );
}

export default function BracketBoard({
  event,
  order,
  selected,
  disabled,
  byes,
  onToggleByes,
  onResize,
  onImport,
  onFetchRanks,
  onSwap,
  onBeginMove,
  onOpenMatch,
  onOpenTeam,
}) {
  const matches = resolveBracket(event);
  const champion = matches.at(-1).winner;
  const [picked, setPicked] = useState(null); // click/keyboard move source
  const [dragFrom, setDragFrom] = useState(null);
  const [over, setOver] = useState(null);
  const [announce, setAnnounce] = useState("");
  const moving = picked !== null || dragFrom !== null;
  const filled = event.teams.filter(Boolean).length;
  const rounds = stagesFor(event.teams.length);

  useEffect(() => {
    if (picked === null) return;
    const cancel = (e) => {
      if (e.key === "Escape") {
        setPicked(null);
        setAnnounce("Move cancelled.");
      }
    };
    document.addEventListener("keydown", cancel);
    return () => document.removeEventListener("keydown", cancel);
  }, [picked]);

  const teamLabel = (slot) => event.teams[slot] || `empty seed ${slot + 1}`;

  function place(target) {
    const from = picked ?? dragFrom;
    setPicked(null);
    setDragFrom(null);
    setOver(null);
    if (from === null || from === target) {
      setAnnounce("Move cancelled.");
      return;
    }
    setAnnounce(
      `Swapped ${teamLabel(from)} with ${teamLabel(target)}. Save the seeding to publish.`,
    );
    onSwap(from, target);
  }

  function pick(slot) {
    if (picked === slot) {
      setPicked(null);
      setAnnounce("Move cancelled.");
      return;
    }
    if (picked !== null) return place(slot);
    if (!onBeginMove(true)) return;
    setPicked(slot);
    setAnnounce(
      `Moving ${teamLabel(slot)}. Choose another seed to swap with, or press Escape.`,
    );
  }

  function seedRow(match, side) {
    const slot = match.sources[side] - 1;
    const name = event.teams[slot];
    const roster = event.rosters[slot];
    const moved = order[slot] !== slot;
    const won = match.winner === slot + 1;
    const lost = match.winner && !won;
    return (
      <div
        key={side}
        className={cx(
          styles.row,
          styles.seed,
          moving && styles.target,
          over === slot && styles.over,
          (picked === slot || dragFrom === slot) && styles.source,
          moved && styles.moved,
          won && styles.won,
          lost && styles.lost,
        )}
        draggable={Boolean(name) && !disabled}
        onDragStart={(e) => {
          if (!onBeginMove(false)) return e.preventDefault();
          setPicked(null);
          setDragFrom(slot);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", name);
        }}
        onDragEnd={() => {
          setDragFrom(null);
          setOver(null);
        }}
        onDragOver={(e) => {
          if (dragFrom === null) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (over !== slot) setOver(slot);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget) && over === slot)
            setOver(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          place(slot);
        }}
      >
        {name ? (
          <button
            type="button"
            className={styles.grip}
            disabled={disabled}
            aria-pressed={picked === slot}
            aria-label={
              picked === slot ? `Cancel moving ${name}` : `Move ${name}`
            }
            title="Drag, or click then pick a seed"
            onClick={() => pick(slot)}
          >
            ⠿
          </button>
        ) : (
          <span className={styles.grip} aria-hidden="true" />
        )}
        <span className={styles.seedNo}>{slot + 1}</span>
        <button
          type="button"
          className={styles.name}
          disabled={disabled}
          onClick={() => (moving ? place(slot) : onOpenTeam(slot))}
          aria-label={
            moving
              ? `Swap into seed ${slot + 1} (${teamLabel(slot)})`
              : name
                ? `Edit ${name}`
                : `Add team to seed ${slot + 1}`
          }
        >
          {name ? (
            <>
              <span className={styles.teamText}>{name}</span>
              <small className={roster.length < PLAYERS ? styles.short : ""}>
                {Math.min(roster.length, PLAYERS)}/{PLAYERS}
                {roster.length > PLAYERS ? " +sub" : ""}
              </small>
            </>
          ) : (
            <span className={styles.add}>
              {byes ? "Bye · + add team" : "+ Add team"}
            </span>
          )}
          {moved && <em className={styles.was}>was {order[slot] + 1}</em>}
        </button>
        <span className={styles.score}>
          {match.status === "pending" ? "" : match.scores[side]}
        </span>
      </div>
    );
  }

  function resultRow(match, side) {
    const slot = match.slots[side];
    const known = typeof slot === "number";
    const won = known && match.winner === slot;
    return (
      <span
        key={side}
        className={cx(
          styles.row,
          won && styles.won,
          match.winner && !won && styles.lost,
        )}
      >
        <span className={styles.seedNo}>{known ? slot : ""}</span>
        <span className={cx(styles.teamText, !known && styles.tbd)}>
          {known
            ? event.teams[slot - 1] || `Seed ${slot}`
            : slot === null
              ? match.empty
                ? "-"
                : "Bye"
              : `Winner ${matchName(slot.split(" ")[0])}`}
        </span>
        <span className={styles.score}>
          {match.status === "pending" ? "" : match.scores[side]}
        </span>
      </span>
    );
  }

  function card(match) {
    const active = selected.type === "match" && selected.id === match.id;
    const head = (
      <>
        <span className={styles.matchId}>{matchName(match.id)}</span>
        <span className={styles.when}>{match.scheduled || "No time set"}</span>
        <Status match={match} />
      </>
    );
    if (match.round === 0)
      return (
        <article
          key={match.id}
          className={cx(styles.card, active && styles.active)}
        >
          <button
            type="button"
            className={styles.cardHead}
            disabled={disabled || moving}
            onClick={() => onOpenMatch(match.id)}
            aria-label={`Edit ${matchName(match.id)} result and schedule`}
          >
            {head}
          </button>
          {seedRow(match, 0)}
          {seedRow(match, 1)}
        </article>
      );
    return (
      <button
        key={match.id}
        type="button"
        className={cx(
          styles.card,
          styles.cardButton,
          active && styles.active,
          moving && styles.locked,
        )}
        disabled={disabled || moving}
        onClick={() => onOpenMatch(match.id)}
        title={moving ? "Later rounds fill from results only" : undefined}
        aria-label={`Edit ${matchName(match.id)} result and schedule`}
      >
        <span className={styles.cardHead}>{head}</span>
        {resultRow(match, 0)}
        {resultRow(match, 1)}
      </button>
    );
  }

  return (
    <div className={styles.board}>
      <div className={styles.toolbar}>
        <p className={styles.hint}>
          <span>
            {filled} team{filled === 1 ? "" : "s"}
          </span>
          {moving
            ? "Drop on a first-round seed to swap · Esc cancels"
            : "Drag ⠿ to swap · click a team to edit · click a match header to score"}
        </p>
        <label className={styles.sizePicker}>
          Seeds
          <select
            value={event.teams.length}
            disabled={disabled || !onResize}
            onChange={(e) => onResize?.(Number(e.target.value))}
          >
            {sizes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label
          className={styles.toggle}
          title="On when registration is closed: teams without an opponent advance automatically."
        >
          <input
            type="checkbox"
            checked={byes}
            disabled={disabled || !onToggleByes}
            onChange={onToggleByes ?? undefined}
          />
          Empty seeds are byes
        </label>
        <button
          type="button"
          className={styles.ghost}
          disabled={disabled || moving || !onFetchRanks || filled === 0}
          onClick={onFetchRanks ?? undefined}
          title="Look up every player's current competitive rank"
        >
          {onFetchRanks ? "Fetch ranks" : "Fetching ranks…"}
        </button>
        <button
          type="button"
          className={styles.ghost}
          disabled={disabled || moving}
          onClick={onImport}
        >
          Import from Discord
        </button>
      </div>
      <div className={styles.rounds} style={{ "--rounds": rounds.length }}>
        {rounds.map((stage) => {
          const list = matches.filter((m) => m.stage === stage);
          return (
            <div className={styles.round} key={stage}>
              <h2 className={styles.roundTitle}>
                {stage === "Grand final" ? "Final" : stage}{" "}
                <span>{list[0].format}</span>
              </h2>
              <div className={styles.roundMatches}>{list.map(card)}</div>
            </div>
          );
        })}
        <div className={styles.round}>
          <h2 className={styles.roundTitle}>Champion</h2>
          <div className={styles.roundMatches}>
            <div className={cx(styles.champion, champion && styles.crowned)}>
              {champion ? event.teams[champion - 1] : "TBD"}
            </div>
          </div>
        </div>
      </div>
      <p className={styles.srOnly} aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
