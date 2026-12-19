"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const format = (ms) => {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
};

// Ticks down to the next shop reset. Once it passes, the page reloads its data
// so the new shop shows up without a manual refresh.
export default function Countdown({ until }) {
  const router = useRouter();
  const [left, setLeft] = useState(() => until - Date.now());
  useEffect(() => {
    const tick = () => {
      const next = until - Date.now();
      setLeft(next);
      if (next <= 0) router.refresh();
    };
    tick();
    const timer = setInterval(tick, 15000);
    return () => clearInterval(timer);
  }, [until, router]);
  return <span suppressHydrationWarning>{left > 0 ? format(left) : "a moment"}</span>;
}
