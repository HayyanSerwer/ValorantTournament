"use client";
import { useActionState } from "react";
import { saveEvent } from "./actions";

const fields = [
  ["title", "Event name", 60],
  ["dates", "Event dates", 100],
  ["server", "Server region", 60],
  ["prize", "Prize pool", 80],
  ["announcementTitle", "Announcement title", 100],
];

export default function EventEditor({ event }) {
  const [state, action, pending] = useActionState(saveEvent, null);
  return (
    <form action={action} className="admin-editor">
      <fieldset disabled={pending}>
        <section className="admin-section">
          <h2>Event details</h2>
          <p>Saved changes are visible to everyone browsing the tournament.</p>
          <div className="admin-fields">
            {fields.map(([name, label, max]) => (
              <label key={name}>
                {label}
                <input
                  name={name}
                  defaultValue={event[name]}
                  maxLength={max}
                  required
                />
              </label>
            ))}
          </div>
          <label>
            Announcement
            <textarea
              name="announcement"
              defaultValue={event.announcement}
              maxLength={1200}
              required
              rows={4}
            />
          </label>
        </section>
        <section className="admin-section">
          <h2>Teams</h2>
          <p>
            Add confirmed team names in bracket order. Leave a slot blank until
            a team is confirmed.
          </p>
          <div className="admin-fields">
            {event.teams.map((team, index) => (
              <label key={index}>
                Team slot {index + 1}
                <input
                  name={`team-${index}`}
                  defaultValue={team}
                  maxLength={40}
                  placeholder="Unconfirmed"
                />
              </label>
            ))}
          </div>
        </section>
        <div className="admin-save">
          <p
            role="status"
            className={`form-message ${state?.error ? "error" : ""}`}
          >
            {state?.message}
          </p>
          <button className="button primary" type="submit">
            {pending ? "Publishing…" : "Publish changes"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
