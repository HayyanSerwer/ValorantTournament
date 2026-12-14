"use client";
import { useEffect, useRef, useState } from "react";
const storageKey = "paki-gang-roster-draft-v1";
export default function RegistrationDialog({ onClose }) {
  const dialogRef = useRef(null);
  const formRef = useRef(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  function notify(text, isError = false) {
    setMessage(text);
    setError(isError);
  }
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (
        saved &&
        ["team", "captain", "players"].every(
          (key) => typeof saved[key] === "string",
        )
      ) {
        for (const key of ["team", "captain", "players"])
          formRef.current.elements.namedItem(key).value = saved[key];
      }
    } catch {
      /* The form remains available when device storage is disabled. */
    }
    return () => dialog.close();
  }, []);
  function saveDraft(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.team = data.team.trim();
    data.captain = data.captain.trim();
    const players = data.players
      .split("\n")
      .map((player) => player.trim())
      .filter(Boolean);
    if (!data.team || !data.captain)
      return notify("Please enter a team name and captain username.", true);
    if (players.length !== 5)
      return notify("Add exactly five starting players, one per line.", true);
    if (new Set(players.map((player) => player.toLowerCase())).size !== 5)
      return notify("Each starting player must be unique.", true);
    data.players = players.join("\n");
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
      notify(
        "Draft saved on this device. It has not been submitted to tournament organizers.",
      );
    } catch {
      notify(
        "Could not save: device storage is unavailable. Keep a copy of your roster before closing.",
        true,
      );
    }
  }
  function clearDraft() {
    try {
      localStorage.removeItem(storageKey);
      formRef.current.reset();
      notify("Saved draft cleared.");
    } catch {
      notify(
        "Could not clear the saved draft: device storage is unavailable.",
        true,
      );
    }
  }
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="register-title"
      onCancel={onClose}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.target === event.currentTarget &&
          (event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom)
        )
          onClose();
      }}
    >
      <form ref={formRef} onSubmit={saveDraft} onInput={() => notify("")}>
        <div className="dialog-top">
          <span className="eyebrow muted">COMMUNITY CLASH / TEAM DRAFT</span>
          <button
            type="button"
            className="close-button"
            aria-label="Close registration"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <h2 id="register-title">Create team draft.</h2>
        <p className="form-intro">
          Create a roster draft on this device. Registration isn’t connected to
          organizers yet.
        </p>
        <label>
          Team name
          <input name="team" required maxLength={40} placeholder="Team name" />
        </label>
        <label>
          Captain’s Discord username
          <input
            name="captain"
            required
            maxLength={50}
            placeholder="Your Discord username"
          />
        </label>
        <label>
          Starting roster <span>(5 players, one per line)</span>
          <textarea
            name="players"
            required
            rows={5}
            placeholder={
              "Player 1 — Riot ID#TAG\nPlayer 2 — Riot ID#TAG\nPlayer 3 — Riot ID#TAG\nPlayer 4 — Riot ID#TAG\nPlayer 5 — Riot ID#TAG"
            }
          />
        </label>
        <p
          className={`form-message ${error ? "error" : ""}`}
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
        <button className="button primary" type="submit">
          Save roster draft <span>↗</span>
        </button>
        <button className="delete-draft" type="button" onClick={clearDraft}>
          Clear saved draft
        </button>
      </form>
    </dialog>
  );
}
