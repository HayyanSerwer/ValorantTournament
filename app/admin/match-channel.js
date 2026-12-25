"use client";
import { useEffect, useState } from "react";
import { discordMatchChannel } from "./actions";
import styles from "./admin.module.css";

const networkError = { error: "Could not check the Discord channel. Try refreshing." };

export default function MatchChannel({ id, revision, ready, blocked }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState("load");
  useEffect(() => {
    let active = true;
    discordMatchChannel(id, "load", revision)
      .catch(() => networkError)
      .then((response) => {
        if (!active) return;
        setResult(response);
        setBusy(null);
      });
    return () => { active = false; };
  }, [id, revision]);

  async function run(kind) {
    const channel = result?.channel;
    if (kind === "delete" && !window.confirm(
      `Delete #${channel.name} from Discord? Its messages will be permanently deleted.`,
    )) return;

    setBusy(kind);
    try {
      setResult(await discordMatchChannel(id, kind, revision, channel?.id));
    } catch {
      setResult(networkError);
    } finally {
      setBusy(null);
    }
  }

  const channel = result?.channel;
  const status = busy === "load" ? "Checking Discord…"
    : busy === "create" ? "Adding channel…"
    : busy === "delete" ? "Deleting channel…"
    : result?.error ?? result?.message ?? (result?.unconfigured
      ? "Set DISCORD_MATCH_CATEGORY_ID and the bot token to enable match channels."
      : channel ? (channel.previousMatchup ? "This channel is for a previous matchup." : "")
      : ready ? "No match channel yet." : "Both teams must be known to add a channel.");

  return (
    <div className={styles.discordResult}>
      <span className={styles.copyFeedback}>Discord match channel</span>
      <div className={styles.matchChannelActions}>
        {channel && (
          <>
            <a href={channel.url} target="_blank" rel="noreferrer">#{channel.name}</a>
            <button type="button" className={styles.danger} disabled={Boolean(busy)} onClick={() => run("delete")}>
              Delete channel
            </button>
          </>
        )}
        {result?.error && (
          <button type="button" className={styles.ghost} disabled={Boolean(busy)} onClick={() => run("load")}>
            Refresh status
          </button>
        )}
        {result && !result.error && !result.unconfigured && !channel && ready && (
          <button type="button" className={styles.ghost} disabled={Boolean(busy) || blocked} onClick={() => run("create")}>
            Add channel
          </button>
        )}
      </div>
      <div className={styles.copyFeedback} role="status">{status}</div>
    </div>
  );
}
