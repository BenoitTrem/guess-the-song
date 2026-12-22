import { useEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { Crown } from "lucide-react";
import type { GameState, Player } from "../hooks/useLobby";
import "./Results.css";

type Props = {
  game: GameState;
  players: Player[];
  isHost: boolean;
  onReplay: () => void;
};

const ROW = 72; // row height + gap, in px

function Row({
  name,
  score,
  rank,
  place,
  top,
  done,
}: {
  name: string;
  score: number;
  rank: number; // shown number
  place: number; // position in the list
  top: number;
  done: boolean;
}) {
  const before = useRef(place);
  const [rising, setRising] = useState(false);

  useEffect(() => {
    const passed = place < before.current;
    before.current = place;
    if (!passed) return;
    setRising(true);
    const t = setTimeout(() => setRising(false), 600);
    return () => clearTimeout(t);
  }, [place]);

  const medal = score > 0 && rank <= 3 ? `medal-${rank}` : "";

  return (
    <li
      className={`res-row ${rising ? "rising" : ""}`}
      style={{ transform: `translateY(${place * ROW}px)` }}
    >
      <div
        className={`res-card ${medal} ${done && rank === 1 ? "champion" : ""}`}
      >
        <div
          className="res-bar"
          style={{ transform: `scaleX(${top ? score / top : 0})` }}
        />
        <span className="res-rank">{rank}</span>
        <span className="res-name">
          {medal === "medal-1" && <Crown size={20} className="res-crown" />}
          <span className="res-text">{name}</span>
        </span>
        <span className="res-pts">{Math.round(score).toLocaleString()}</span>
      </div>
    </li>
  );
}

export default function Results({ game, players, isHost, onReplay }: Props) {
  const history = game.history?.length ? game.history : [game.scores];
  const [progress, setProgress] = useState(0); // 0 to history.length
  const done = progress >= history.length;
  const skip = useRef(false);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const duration = Math.min(10000, Math.max(5000, history.length * 700));
    const begin = performance.now() + 600; // short suspense
    let frame = 0;

    const tick = (now: number) => {
      const t =
        reduced || skip.current
          ? 1
          : Math.min(1, Math.max(0, (now - begin) / duration));
      setProgress(t * history.length);
      if (t < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [history.length]);

  const step = Math.min(Math.floor(progress), history.length - 1);
  const f = Math.min(1, progress - step);
  const eased = 1 - Math.pow(1 - f, 3); // fast hit, soft landing

  const scoreOf = (id: string) => {
    const from = step > 0 ? (history[step - 1][id] ?? 0) : 0;
    const to = history[step][id] ?? 0;
    return from + (to - from) * eased;
  };

  const sorted = [...players].sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
  const top = Math.max(0, ...players.map((p) => game.scores[p.id] ?? 0));
  const winners = players.filter((p) => (game.scores[p.id] ?? 0) === top);

  useEffect(() => {
    if (!done || top === 0) return;
    const base = {
      particleCount: 90,
      spread: 70,
      disableForReducedMotion: true,
      colors: ["#fbbf24", "#fde68a", "#f59e0b", "#ffffff"],
    };
    confetti({ ...base, angle: 60, origin: { x: 0, y: 0.7 } });
    confetti({ ...base, angle: 120, origin: { x: 1, y: 0.7 } });
  }, [done]);

  let title = "Counting the points...";
  if (done) {
    if (top === 0) title = "Nobody scored this time";
    else if (winners.length === 1) title = `🏆 ${winners[0].name} wins!`;
    else title = `It's a tie: ${winners.map((w) => w.name).join(", ")}`;
  }

  return (
    <div className="guess">
      <h2 key={title} className="res-title">
        {title}
      </h2>
      {!done && (
        <button className="secondary" onClick={() => (skip.current = true)}>
          Skip
        </button>
      )}

      <ol className="res-list" style={{ height: players.length * ROW }}>
        {players.map((p) => {
          const score = scoreOf(p.id);
          return (
            <Row
              key={p.id}
              name={p.name}
              score={score}
              rank={1 + players.filter((o) => scoreOf(o.id) > score).length}
              place={sorted.indexOf(p)}
              top={top}
              done={done}
            />
          );
        })}
      </ol>

      {done &&
        (isHost ? (
          <button className="start-btn" onClick={onReplay}>
            Play again
          </button>
        ) : (
          <p className="hint">
            Waiting for the leader to start another game...
          </p>
        ))}
    </div>
  );
}
