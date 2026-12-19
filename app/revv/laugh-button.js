"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./revv.module.css";

const EMOJI = ["😹", "🫵"];
const PER_BURST = 36;
const COOLDOWN = 900;

// One burst of falling emoji, Discord-confetti style. Every piece is a fixed,
// pointer-transparent span animated with transform/opacity only, and removed
// when its fall ends.
function makeBurst(id) {
  return Array.from({ length: PER_BURST }, (_, i) => ({
    key: `${id}-${i}`,
    emoji: EMOJI[Math.floor(Math.random() * EMOJI.length)],
    left: Math.random() * 100,
    size: 22 + Math.random() * 26,
    delay: Math.random() * 600,
    duration: 1800 + Math.random() * 1600,
    drift: (Math.random() - 0.5) * 160,
    spin: (Math.random() - 0.5) * 720,
  }));
}

export default function LaughButton() {
  const [pieces, setPieces] = useState([]);
  const last = useRef(0);
  const bursts = useRef(0);

  const rain = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = Date.now();
    if (now - last.current < COOLDOWN) return;
    last.current = now;
    const burst = makeBurst(++bursts.current);
    setPieces((current) => [...current, ...burst]);
  }, []);

  // A welcome burst when the page opens.
  useEffect(() => {
    const timer = setTimeout(rain, 400);
    return () => clearTimeout(timer);
  }, [rain]);

  const done = (key) =>
    setPieces((current) => current.filter((piece) => piece.key !== key));

  return (
    <>
      <button
        type="button"
        className={styles.laugh}
        aria-label="Laugh at Revv"
        onPointerEnter={rain}
        onFocus={rain}
        onClick={rain}
      >
        <span aria-hidden="true">😹</span>
      </button>
      <div className={styles.rain} aria-hidden="true">
        {pieces.map((piece) => (
          <span
            key={piece.key}
            className={styles.drop}
            onAnimationEnd={() => done(piece.key)}
            style={{
              left: `${piece.left}%`,
              fontSize: `${piece.size}px`,
              animationDelay: `${piece.delay}ms`,
              animationDuration: `${piece.duration}ms`,
              "--drift": `${piece.drift}px`,
              "--spin": `${piece.spin}deg`,
            }}
          >
            {piece.emoji}
          </span>
        ))}
      </div>
    </>
  );
}
