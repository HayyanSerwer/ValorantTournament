"use client";
import { useCallback, useEffect, useRef, useState } from "react";
const interval = 2000;
export default function useLiveEvent(initial, initialRanks = null, watchRanks = false) {
  const [event, setEvent] = useState(initial);
  const [connected, setConnected] = useState(true);
  const [ranks, setRanks] = useState(initialRanks?.players ?? {});
  const revision = useRef(initial.revision);
  const rankRevision = useRef(initialRanks ? initialRanks.revision ?? 0 : -1);
  useEffect(() => {
    setEvent((current) =>
      initial.revision >= current.revision ? initial : current,
    );
  }, [initial]);
  useEffect(() => {
    revision.current = Math.max(revision.current, event.revision);
  }, [event]);
  useEffect(() => {
    if (!initialRanks || (initialRanks.revision ?? 0) <= rankRevision.current) return;
    rankRevision.current = initialRanks.revision ?? 0;
    setRanks(initialRanks.players);
  }, [initialRanks]);
  useEffect(() => {
    let active = true;
    let timer;
    let controller;
    let running = false;
    let failures = 0;
    async function refresh() {
      clearTimeout(timer);
      if (!active || document.hidden || !navigator.onLine || running) return;
      running = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const rankQuery = watchRanks ? `&ranksSince=${rankRevision.current}` : "";
        const response = await fetch(
          `/api/tournament?since=${revision.current}${rankQuery}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) throw new Error("Refresh failed");
        if (response.status !== 204) {
          const { ranks: nextRanks, ...next } = await response.json();
          if (active && next.revision > revision.current) {
            revision.current = next.revision;
            setEvent(next);
          }
          if (active && nextRanks && nextRanks.revision > rankRevision.current) {
            rankRevision.current = nextRanks.revision;
            setRanks(nextRanks.players);
          }
        }
        failures = 0;
        if (active && navigator.onLine) setConnected(true);
      } catch {
        failures = Math.min(failures + 1, 4);
        if (active) setConnected(false);
      } finally {
        clearTimeout(timeout);
        running = false;
        if (active && !document.hidden && navigator.onLine)
          timer = setTimeout(refresh, interval * 2 ** failures + Math.random() * 400);
      }
    }
    function syncPolling() {
      if (!navigator.onLine) setConnected(false);
      refresh();
    }
    document.addEventListener("visibilitychange", syncPolling);
    window.addEventListener("online", syncPolling);
    window.addEventListener("offline", syncPolling);
    syncPolling();
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", syncPolling);
      window.removeEventListener("online", syncPolling);
      window.removeEventListener("offline", syncPolling);
    };
  }, [watchRanks]);
  // Lets the caller hand over data it already has (e.g. a save result).
  const accept = useCallback((next) => {
    if (next.revision <= revision.current) return;
    revision.current = next.revision;
    setEvent(next);
  }, []);
  return { event, connected, accept, ranks };
}
