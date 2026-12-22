import { useEffect, useRef, useState } from "react";
import type {
  Feedback,
  GameState,
  Live,
  Player,
  Round,
} from "../hooks/useLobby";
import { loadYouTubeApi } from "../hooks/youtube";
import "./GuessPage.css";
import { getVolume, useVolume } from "../hooks/volume";
import confetti from "canvas-confetti";
import Results from "./Results";

type Props = {
  game: GameState;
  players: Player[];
  myId: string;
  feedback: Feedback | null;
  onGuess: (text: string, hidden: boolean) => void;
  isHost: boolean;
  onReplay: () => void;
  live: Live | null;
  onTyping: (text: string, hidden: boolean) => void;
  pauseButton?: React.ReactNode;
};

const FOUND_PHRASES = [
  "{name} found it!",
  "{name} nailed it!",
  "{name} knew that one!",
  "{name} is on fire!",
  "{name} has golden ears!",
  "{name} is in the zone!",
  "{name} knows the vibes",
  "{name} is cooking!",
  "Who let {name} cook?",
  "{name} is the human Shazam",
  "{name} has this on repeat",
  "{name} sang it in the shower",
  "{name} knows every word",
  "{name}'s playlist is paying off",
  "{name} has great taste",
  "Big brain move by {name}",
  "Round of applause for {name}!",
  "{name} did their homework",
  "{name} pretends that was hard",
  "{name} totally didn't guess that",
  "{name} will not shut up about this",
  "{name} has cried to this one",
  "{name} does this at karaoke",
  "{name}'s mom played this a lot",
  "Caught {name} being a superfan",
  "{name}, we need to talk",
  "Suspicious... very suspicious, {name}",
  "Too slow! {name} got it",
  "{name} got it, hurry up!",
];

const FIRST_PHRASES = [
  "{name} got it first!",
  "{name} was the fastest!",
  "{name} struck first!",
  "Lightning fast, {name}!",
  "{name} opened the party!",
  "{name} leads the way!",
  "{name} showed everyone how it's done",
  "{name} didn't even blink",
  "Speed demon: {name}!",
  "{name} beat you all to it!",
  "{name} came prepared",
  "{name} definitely owns the vinyl",
  "{name} wrote this song, apparently",
  "{name} is cheating and isn't even being subtle about it.",
];

type Toast = {
  id: number;
  text: string;
  emoji: string;
  x: number;
  y: number;
  rot: number;
  bg: string;
  fg: string;
  first: boolean;
};

const PALETTE = [
  { bg: "#fbbf24", fg: "#1a1030" },
  { bg: "#f472b6", fg: "#1a1030" },
  { bg: "#4ade80", fg: "#052e16" },
  { bg: "#a78bfa", fg: "#1a1030" },
  { bg: "#38bdf8", fg: "#082f49" },
  { bg: "#fb923c", fg: "#431407" },
  { bg: "#ef4444", fg: "#ffffff" },
  { bg: "#2563eb", fg: "#ffffff" },
  { bg: "#2dd4bf", fg: "#042f2e" },
  { bg: "#a3e635", fg: "#1a2e05" },
  { bg: "#c026d3", fg: "#ffffff" },
  { bg: "#f8fafc", fg: "#0b1120" },
];

const EMOJIS = [
  "🎉",
  "🔥",
  "🎯",
  "⚡",
  "🧠",
  "👏",
  "🚀",
  "💥",
  "🎶",
  "😎",
  "🤯",
  "🏆",
  "🎸",
  "🎤",
  "🥁",
  "🎧",
  "💃",
  "🕺",
  "👑",
  "💎",
  "🌟",
  "🦄",
  "🐐",
  "🍾",
];

const BOTTOM_CHANCE = 0.25;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

const pick = <T,>(items: T[]): T =>
  items[Math.floor(Math.random() * items.length)];

export function SoundOrb({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    let frame = 0;
    let last = performance.now();
    let t = 0;
    let energy = 0;

    const dot = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < (playingRef.current ? 32 : 100)) return;

      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      energy += ((playingRef.current ? 1 : 0) - energy) * dt * 4;
      t += dt * (0.12 + energy * 0.88);

      const kick = energy * Math.pow(1 - ((t * 2) % 1), 3);
      const hue = (t * 25) % 360;

      ctx.fillStyle = `hsl(${hue + 40} 45% ${8 + kick * 6}%)`;
      ctx.fillRect(0, 0, 640, 360);

      // sparks
      for (let i = 0; i < 20; i++) {
        const a = i * 2.4 + t * (0.15 + (i % 5) * 0.07);
        const r = 130 + ((i * 37) % 180);
        dot(
          320 + Math.cos(a) * r,
          180 + Math.sin(a) * r * 0.6,
          2 + (i % 3),
          `hsl(${hue + i * 18} 90% 75%)`,
        );
      }

      // spikes
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      for (let i = 0; i < 36; i++) {
        const k = Math.min(i, 36 - i);
        const amp = Math.abs(
          Math.sin(k * 0.9 + t * 7) * Math.sin(k * 0.34 - t * 4),
        );
        const len = 5 + energy * amp * 75 + kick * 14;
        const a = (i / 36) * Math.PI * 2 - Math.PI / 2;
        const inner = 70 + kick * 10;
        ctx.strokeStyle = `hsl(${hue + k * 10} 95% 65%)`;
        ctx.beginPath();
        ctx.moveTo(320 + Math.cos(a) * inner, 180 + Math.sin(a) * inner);
        ctx.lineTo(
          320 + Math.cos(a) * (inner + len),
          180 + Math.sin(a) * (inner + len),
        );
        ctx.stroke();
      }

      // orb
      dot(320, 180, 56 + kick * 10, `hsl(${hue} 85% 55%)`);

      ctx.fillStyle = "#fff";
      ctx.font = "50px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("♪", 320, 182);
    };

    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvas} width={320} height={180} className="sound-orb" />;
}

function ClipPlayer({
  round,
  revealed,
  paused,
  canSeek,
}: {
  round: Round;
  revealed: boolean;
  paused: boolean;
  canSeek: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<any>(null);
  const volume = useVolume();
  const pausedRef = useRef(paused);
  const resume = useRef<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    pausedRef.current = paused;

    if (!paused) {
      resume.current?.();
      resume.current = null;
      return;
    }

    const p = player.current;
    const state = p?.getPlayerState?.();
    // 0 = ended, 2 = already paused
    if (state === undefined || state === 0 || state === 2) return;
    p.pauseVideo();
    resume.current = () => player.current?.playVideo();
  }, [paused]);

  const [offset, setOffset] = useState(0);

  const [elapsed, setElapsed] = useState(0);
  const scrubbed = useRef(false);

  const loaded = useRef(false);
  const playedAt = useRef(0);
  const playedFrom = useRef(0);

  const play = () => {
    const p = player.current;
    if (!p?.loadVideoById) return;
    const from = round.start + (canSeek ? offset : 0);

    if (
      p.getPlayerState?.() === 3 &&
      playedFrom.current === from &&
      Date.now() - playedAt.current < 3000
    )
      return;

    playedFrom.current = from;
    playedAt.current = Date.now();
    scrubbed.current = false;
    setElapsed(from - round.start);

    if (loaded.current) {
      p.seekTo(from, true);
      p.playVideo();
    } else {
      loaded.current = true;
      p.loadVideoById({ videoId: round.videoId, startSeconds: from });
    }
  };

  useEffect(() => {
    if (!playing) return;
    const end = round.start + round.length;
    let frame = 0;
    let lastTime = -1;
    let lastAt = 0;

    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (scrubbed.current) return;

      const time = player.current?.getCurrentTime?.() ?? 0;
      // right after a click, skip the old position still being reported
      const stale =
        Date.now() - playedAt.current < 1000 &&
        (time < playedFrom.current - 0.5 || time > playedFrom.current + 1);
      if (stale) return;

      // YouTube updates the time in steps, so fill in the gaps
      const now = performance.now();
      if (time !== lastTime) {
        lastTime = time;
        lastAt = now;
      }
      const smooth = time + Math.min((now - lastAt) / 1000, 0.3);

      setElapsed(Math.max(0, Math.min(smooth - round.start, round.length)));
      if (smooth >= end) player.current?.pauseVideo();
    };

    frame = requestAnimationFrame(tick);

    // backup stop: this still runs when the tab is hidden
    const backup = setInterval(() => {
      if (scrubbed.current || Date.now() - playedAt.current < 1000) return;
      if ((player.current?.getCurrentTime?.() ?? 0) >= end)
        player.current?.pauseVideo();
    }, 200);

    return () => {
      cancelAnimationFrame(frame);
      clearInterval(backup);
    };
  }, [playing, round.start, round.length]);

  useEffect(() => {
    let cancelled = false;

    loadYouTubeApi().then(() => {
      if (cancelled || !box.current) return;
      const target = document.createElement("div");
      box.current.innerHTML = "";
      box.current.appendChild(target);

      player.current = new window.YT.Player(target, {
        width: "100%",
        height: "100%",
        playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
        events: {
          onReady: () => {
            player.current?.setVolume?.(getVolume());
            if (pausedRef.current) resume.current = play;
            else play();
          },
          onStateChange: (e: any) => {
            setPlaying(e.data === 1);
          },
        },
      });
    });
    return () => {
      cancelled = true;
      resume.current = null;
      player.current?.destroy?.();
      player.current = null;
      setPlaying(false);
      loaded.current = false;
    };
  }, [round.index]);

  useEffect(() => {
    player.current?.setVolume?.(volume);
  }, [volume]);

  return (
    <div className="clip">
      <div className="clip-frame">
        <div ref={box} className="clip-video" />
        {!revealed && (
          <div className="clip-cover">
            <SoundOrb playing={playing} />
          </div>
        )}
      </div>
      <div className="clip-time">
        {elapsed.toFixed(2)}s / {round.length}s
      </div>
      {canSeek && (
        <label className="clip-seek">
          Replay from {offset}s / {round.length}s
          <input
            type="range"
            min={0}
            max={round.length - 0.5}
            step={0.5}
            value={offset}
            onChange={(e) => {
              const next = Number(e.target.value);
              scrubbed.current = true;
              resume.current = null;
              player.current?.pauseVideo();
              setOffset(next);
              setElapsed(next);
            }}
            onPointerUp={(e) => {
              if (e.pointerType === "mouse")
                document
                  .querySelector<HTMLInputElement>(
                    ".guess-box input:not([type=checkbox])",
                  )
                  ?.focus();
            }}
          />
        </label>
      )}
      <div className="clip-buttons">
        <button
          className="secondary"
          onMouseDown={(e) => e.preventDefault()}
          onClick={play}
        >
          Replay clip
        </button>
        {playing && (
          <button
            className="secondary"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => player.current?.pauseVideo()}
          >
            Stop
          </button>
        )}
      </div>
    </div>
  );
}

const MIN_STREAK = 2;

function PlayerName({ name, streak }: { name: string; streak: number }) {
  if (streak < MIN_STREAK) return <span>{name}</span>;
  const level = Math.min(streak - 1, 5);
  return (
    <span className="streak-name" data-level={level}>
      <span className="streak-text">{name}</span>
      <span key={streak} className="flame" title={`${streak} in a row`}>
        <span className="flame-icon">🔥</span>
        <small>{streak}</small>
      </span>
    </span>
  );
}

function LiveGuesses({
  live,
  round,
  players,
  solved,
}: {
  live: Live | null;
  round: Round;
  players: Player[];
  solved: string[];
}) {
  const [flash, setFlash] = useState<Record<string, boolean>>({});
  const seen = useRef<Record<string, number> | null>(null);

  // ignore data left over from another round
  const data = live && live.round === round.index ? live : null;

  useEffect(() => {
    const now = data?.wrong ?? {};
    const before = seen.current;
    seen.current = { ...now };
    if (!before) return; // first look: just remember the counts, no flash

    for (const id of Object.keys(now)) {
      if (now[id] > (before[id] ?? 0)) {
        setFlash((f) => ({ ...f, [id]: true }));
        window.setTimeout(() => setFlash((f) => ({ ...f, [id]: false })), 1000);
      }
    }
  }, [data?.wrong]);

  const guessers = players.filter(
    (p) => p.id !== round.ownerId && !solved.includes(p.id),
  );
  if (guessers.length === 0) return null;

  return (
    <div className="live-guesses">
      <p className="hint">Live guesses</p>
      {guessers.map((p) => (
        <div className="live-row" key={p.id}>
          <span className="live-name">{p.name}</span>
          <input
            readOnly
            tabIndex={-1}
            aria-label={`${p.name}'s guess`}
            className={flash[p.id] ? "wrong" : ""}
            value={data?.texts[p.id] ?? ""}
            placeholder={data?.hidden[p.id] ? "Hidden" : "..."}
          />
        </div>
      ))}
    </div>
  );
}

function Scoreboard({
  players,
  game,
  revealing,
}: {
  players: Player[];
  game: GameState;
  revealing: boolean;
}) {
  const sorted = [...players].sort(
    (a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0),
  );

  return (
    <ul className="scoreboard">
      {sorted.map((p) => {
        const got = game.solved.includes(p.id);
        return (
          <li key={p.id} className={got ? "solved" : ""}>
            <PlayerName name={p.name} streak={game.streaks?.[p.id] ?? 0} />

            <span className="score-info">
              {got && (
                <span className="points-gained">
                  {revealing ? `+${game.gained[p.id] ?? 0}` : "Found it!"}
                </span>
              )}

              <span className="total-score">
                {(game.scores[p.id] ?? 0).toLocaleString()} pts
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function GuessPage({
  game,
  players,
  myId,
  feedback,
  onGuess,
  isHost,
  onReplay,
  live,
  onTyping,
  pauseButton,
}: Props) {
  const [text, setText] = useState("");
  const [seen, setSeen] = useState(0);
  const [hidden, setHidden] = useState(
    () => sessionStorage.getItem("gts-hide-guess") === "1",
  );
  const roundIndex = game.round?.index ?? -1;

  useEffect(() => {
    setText("");
    onTyping("", hidden);
  }, [roundIndex]);

  useEffect(() => {
    if (!feedback?.correct) return;
    if (Date.now() - feedback.n > 2000) return;

    confetti({
      particleCount: feedback.perfect ? 160 : 80,
      spread: feedback.perfect ? 90 : 65,
      origin: { y: 0.6 },
      disableForReducedMotion: true,
    });
  }, [feedback?.n]);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const lastColor = useRef("");
  const seenSolved = useRef<{ round: number; ids: string[] } | null>(null);

  useEffect(() => {
    const prev = seenSolved.current;
    seenSolved.current = { round: roundIndex, ids: game.solved };

    if (!prev || prev.round !== roundIndex) return;

    const fresh = game.solved.filter((id) => !prev.ids.includes(id));
    fresh.forEach((id, i) => {
      if (id === myId) return;
      const name = players.find((p) => p.id === id)?.name ?? "Someone";
      const first = prev.ids.length === 0 && i === 0;
      const text = pick(first ? FIRST_PHRASES : FOUND_PHRASES).replace(
        "{name}",
        name,
      );

      const colors = pick(PALETTE.filter((c) => c.bg !== lastColor.current));
      lastColor.current = colors.bg;
      const atBottom = Math.random() < BOTTOM_CHANCE;
      const narrow = window.innerWidth < 600;

      const toast: Toast = {
        id: toastId.current++,
        text,
        emoji: pick(EMOJIS),
        x: narrow ? rand(25, 75) : rand(12, 88),
        y: atBottom ? rand(88, 94) : rand(6, 14),
        rot: rand(-12, 12),
        bg: colors.bg,
        fg: colors.fg,
        first,
      };
      setToasts((t) => [...t, toast].slice(-4));
      window.setTimeout(
        () => setToasts((t) => t.filter((x) => x.id !== toast.id)),
        3200,
      );
    });
  }, [game.solved, roundIndex]);

  if (game.phase === "results")
    return (
      <Results
        game={game}
        players={players}
        isHost={isHost}
        onReplay={onReplay}
      />
    );

  const round = game.round;
  if (!round) return null;

  const revealing = game.phase === "reveal";
  const isOwner = round.ownerId === myId;
  const solved = game.solved.includes(myId);
  const locked = isOwner || solved;

  const submit = () => {
    if (!text.trim() || locked) return;
    onGuess(text.trim(), hidden);
    setText("");
  };

  const wrong =
    feedback !== null &&
    feedback.round === round.index &&
    !feedback.correct &&
    feedback.n > seen;

  return (
    <div className="guess">
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.first ? "first" : ""}`}
            style={
              {
                left: `${t.x}%`,
                top: `${t.y}%`,
                "--rot": `${t.rot}deg`,
                "--toast-bg": t.bg,
                "--toast-fg": t.fg,
              } as React.CSSProperties
            }
          >
            <span className="toast-emoji">{t.emoji}</span>
            {t.text}
          </div>
        ))}
      </div>

      <div className="guess-header">
        <h2>Guess the song</h2>
        <div className="timer-group">
          {pauseButton}
          <span
            className={`timer ${!revealing && game.timeLeft <= 5 ? "urgent" : ""}`}
          >
            {game.timeLeft}s
          </span>
        </div>
      </div>
      <p className="hint">
        Song {round.index + 1} of {round.total}
      </p>

      <ClipPlayer
        key={round.index}
        round={round}
        revealed={revealing}
        paused={game.paused}
        canSeek={!revealing && !locked}
      />

      {revealing && game.reveal ? (
        <div className="reveal">
          <h3>{game.reveal.title}</h3>
          <p>Picked by {game.reveal.ownerName}</p>
          <p className="hint">
            {round.index + 1 < round.total
              ? `Next song in ${game.timeLeft}s...`
              : `Final results in ${game.timeLeft}s...`}
          </p>
        </div>
      ) : (
        <>
          <div className="guess-box">
            {isOwner ? (
              <p className="hint">
                This is your song. Sit tight while the others guess!
              </p>
            ) : solved ? (
              <p className="correct">
                {feedback?.correct && feedback.round === round.index
                  ? feedback.perfect
                    ? "Perfect! "
                    : "Close enough! "
                  : "Correct! "}
                +{game.gained[myId] ?? 0} points. Waiting for the others...
              </p>
            ) : (
              <>
                <label
                  className="hide-toggle"
                  onMouseDown={(e) => e.preventDefault()}
                >
                  <input
                    type="checkbox"
                    checked={hidden}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setHidden(next);
                      sessionStorage.setItem(
                        "gts-hide-guess",
                        next ? "1" : "0",
                      );
                      onTyping(text, next);
                    }}
                  />
                  Hide my guesses
                </label>
                <input
                  placeholder="Song name or artist"
                  value={text}
                  autoFocus
                  maxLength={100}
                  onChange={(e) => {
                    setText(e.target.value);
                    setSeen(feedback?.n ?? 0);
                    onTyping(e.target.value, hidden);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                />
                <button onClick={submit} disabled={!text.trim()}>
                  Guess
                </button>
                <p className="error guess-error" role="status">
                  {wrong ? "Not quite, try again!" : ""}
                </p>
              </>
            )}
          </div>

          {locked && (
            <LiveGuesses
              key={round.index}
              live={live}
              round={round}
              players={players}
              solved={game.solved}
            />
          )}
        </>
      )}

      <Scoreboard players={players} game={game} revealing={revealing} />
    </div>
  );
}
