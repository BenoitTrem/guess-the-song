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
import { Crown } from "lucide-react";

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

export function SoundOrb({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(0.5, 0, 0, 0.5, 0, 0); // draw at half resolution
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
            console.log("player state", e.data, e.target.getCurrentTime());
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
            <span>{p.name}</span>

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

function Results({
  game,
  players,
  isHost,
  onReplay,
}: {
  game: GameState;
  players: Player[];
  isHost: boolean;
  onReplay: () => void;
}) {
  const ranked = [...players].sort(
    (a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0),
  );
  const score = (p: Player) => game.scores[p.id] ?? 0;
  const top = ranked.length ? score(ranked[0]) : 0;
  const winners = ranked.filter((p) => score(p) === top);

  let title = "Nobody scored this time";
  if (top > 0) {
    title =
      winners.length === 1
        ? `${winners[0].name} wins!`
        : `It's a tie: ${winners.map((w) => w.name).join(", ")}`;
  }

  // players with the same score share the same rank
  const ranks: number[] = [];
  ranked.forEach((p, i) => {
    ranks.push(
      i > 0 && score(p) === score(ranked[i - 1]) ? ranks[i - 1] : i + 1,
    );
  });

  return (
    <div className="guess">
      <h2>{title}</h2>
      <ol className="leaderboard">
        {ranked.map((p, i) => (
          <li
            key={p.id}
            className={top > 0 && score(p) === top ? "winner" : ""}
          >
            <span className="rank">{ranks[i]}</span>
            <span className="name">
              {top > 0 && score(p) === top && (
                <Crown size={18} className="crown" />
              )}
              {p.name}
            </span>
            <span className="pts">{score(p).toLocaleString()} pts</span>
          </li>
        ))}
      </ol>
      {isHost ? (
        <button className="start-btn" onClick={onReplay}>
          Play again
        </button>
      ) : (
        <p className="hint">Waiting for the leader to start another game...</p>
      )}
    </div>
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
