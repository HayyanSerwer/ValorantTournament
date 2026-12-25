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
  // Spots are { round, position, label }; teams only swap within their round.
  const [picked, setPicked] = useState(null); // click/keyboard move source
  const [dragFrom, setDragFrom] = useState(null);
  const [over, setOver] = useState(null);
  const [announce, setAnnounce] = useState("");
  const source = picked ?? dragFrom;
  const moving = source !== null;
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

  const isSpot = (spot, other) =>
    spot !== null &&
    spot.round === other.round &&
    spot.position === other.position;

  function place(target) {
    const from = source;
    setPicked(null);
    setDragFrom(null);
    setOver(null);
    if (from === null || from.round !== target.round || isSpot(from, target)) {
      setAnnounce("Move cancelled.");
      return;
    }
    setAnnounce(
      `Swapped ${from.label} with ${target.label}. Save the seeding to publish.`,
    );
    onSwap(from.round, from.position, target.position);
  }

  function pick(spot) {
    if (isSpot(picked, spot)) {
      setPicked(null);
      setAnnounce("Move cancelled.");
      return;
    }
    if (picked !== null) return place(spot);
    if (!onBeginMove(true)) return;
    setPicked(spot);
    setAnnounce(
      `Moving ${spot.label}. Choose another ${rounds[spot.round]} slot to swap with, or press Escape.`,
    );
  }

  function seedContent(slot, name) {
    const count = event.rosters[slot].length;
    const moved = order[slot] !== slot;
    return (
      <>
        {name ? (
          <>
            <span className={styles.teamText}>{name}</span>
            <small className={count < PLAYERS ? styles.short : ""}>
              {Math.min(count, PLAYERS)}/{PLAYERS}
              {count > PLAYERS ? " +sub" : ""}
            </small>
          </>
        ) : (
          <span className={styles.add}>
            {byes ? "Bye · + add team" : "+ Add team"}
          </span>
        )}
        {moved && <em className={styles.was}>was {order[slot] + 1}</em>}
      </>
    );
  }

  function teamRow(match, index, side) {
    const { round } = match;
    const first = round === 0;
    const position = index * 2 + side;
    // First-round slots always have a seed; later ones may still be undecided.
    const number = first ? match.sources[side] : match.slots[side];
    const known = typeof number === "number";
    const name = known ? event.teams[number - 1] : "";
    const label =
      name ||
      (known
        ? `empty seed ${number}`
        : number === null
          ? match.empty
            ? "-"
            : "Bye"
          : `Winner ${matchName(number.split(" ")[0])}`);
    const spot = { round, position, label };
    const target = moving && source.round === round;
    const span = 2 ** round;
    const moved = Math.floor(order[position * span] / span) !== position;
    const won = known && match.winner === number;
    return (
      <div
        key={side}
        className={cx(
          styles.row,
          styles.seed,
          target && styles.target,
          isSpot(over, spot) && styles.over,
          isSpot(source, spot) && styles.source,
          moved && styles.moved,
          won && styles.won,
          match.winner && !won && styles.lost,
        )}
        draggable={Boolean(name) && !disabled}
        onDragStart={(e) => {
          if (!onBeginMove(false)) return e.preventDefault();
          setPicked(null);
          setDragFrom(spot);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", name);
        }}
        onDragEnd={() => {
          setDragFrom(null);
          setOver(null);
        }}
        onDragOver={(e) => {
          if (dragFrom?.round !== round) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (!isSpot(over, spot)) setOver(spot);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget) && isSpot(over, spot))
            setOver(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          place(spot);
        }}
      >
        {name ? (
          <button
            type="button"
            className={styles.grip}
            disabled={disabled || (moving && !target)}
            aria-pressed={isSpot(picked, spot)}
            aria-label={
              isSpot(picked, spot)
                ? `Cancel moving ${name}`
                : `Move ${name} in ${rounds[round]}`
            }
            title={
              first
                ? "Drag, or click then pick a seed"
                : "Drag, or click then pick a slot in this round. Earlier matches move along."
            }
            onClick={() => pick(spot)}
          >
            ⠿
          </button>
        ) : (
          <span className={styles.grip} aria-hidden="true" />
        )}
        <span className={styles.seedNo}>{known ? number : ""}</span>
        <button
          type="button"
          className={styles.name}
          disabled={disabled || (moving && !target)}
          onClick={() => {
            if (moving) place(spot);
            else if (first) onOpenTeam(number - 1);
            else onOpenMatch(match.id);
          }}
          aria-label={
            moving
              ? `Swap with ${label} in ${matchName(match.id)}`
              : !first
                ? `${label}: edit ${matchName(match.id)} result and schedule`
                : name
                  ? `Edit ${name}`
                  : `Add team to seed ${number}`
          }
        >
          {first ? (
            seedContent(number - 1, name)
          ) : (
            <span className={cx(styles.teamText, !known && styles.tbd)}>
              {label}
            </span>
          )}
        </button>
        <span className={styles.score}>
          {match.status === "pending" ? "" : match.scores[side]}
        </span>
      </div>
    );
  }

  function card(match, index) {
    const active = selected.type === "match" && selected.id === match.id;
    return (
      <article
        key={match.id}
        className={cx(
          styles.card,
          active && styles.active,
          moving && source.round !== match.round && styles.locked,
        )}
      >
        <button
          type="button"
          className={styles.cardHead}
          disabled={disabled || moving}
          onClick={() => onOpenMatch(match.id)}
          aria-label={`Edit ${matchName(match.id)} result and schedule`}
        >
          <span className={styles.matchId}>{matchName(match.id)}</span>
          <span className={styles.when}>
            {match.scheduled || "No time set"}
          </span>
          <Status match={match} />
        </button>
        {teamRow(match, index, 0)}
        {teamRow(match, index, 1)}
      </article>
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
            ? `Drop on another ${rounds[source.round]} slot to swap · Esc cancels`
            : "Drag ⠿ in any round to swap · click a team to edit · click a match header to score"}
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
