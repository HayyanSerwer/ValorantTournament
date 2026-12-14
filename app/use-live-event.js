"use client";
import { useCallback, useEffect, useRef, useState } from "react";
const interval = 2000;
export default function useLiveEvent(initial) {
  const [event, setEvent] = useState(initial);
  const [connected, setConnected] = useState(true);
  const revision = useRef(initial.revision);
  useEffect(() => {
    setEvent((current) =>
      initial.revision >= current.revision ? initial : current,
    );
  }, [initial]);
  useEffect(() => {
    revision.current = Math.max(revision.current, event.revision);
  }, [event]);
  useEffect(() => {
    let active = true;
    let timer;
    let controller;
    let running = false;
    async function refresh() {
      clearTimeout(timer);
      if (document.hidden || running) return; // resumes on visibilitychange
      running = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(
          `/api/tournament?since=${revision.current}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) throw new Error("Refresh failed");
        if (response.status !== 204) {
          const next = await response.json();
          if (active && next.revision > revision.current) {
            revision.current = next.revision;
            setEvent(next);
          }
        }
        if (active) setConnected(true);
      } catch {
        if (active) setConnected(false);
      } finally {
        clearTimeout(timeout);
        running = false;
        if (active) timer = setTimeout(refresh, interval);
      }
    }
    function visibility() {
      if (!document.hidden) refresh();
    }
    document.addEventListener("visibilitychange", visibility);
    refresh();
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  // Lets the caller hand over data it already has (e.g. a save result).
  const accept = useCallback((next) => {
    if (next.revision <= revision.current) return;
    revision.current = next.revision;
    setEvent(next);
  }, []);
  return { event, connected, accept };
}
