import { useEffect, useRef, useState } from "react";
import Peer, { type DataConnection } from "peerjs";
import { calcPoints, matchGuess } from "./matchGuess";
import { cleanName, defaultName } from "./useUsername";

export type Player = { id: string; name: string; isHost: boolean };
export type Song = {
  videoId: string;
  title: string;
  start: number; // seconds
  length: number; // seconds, 1 to 10
};
export type Phase =
  | "lobby"
  | "countdown"
  | "pick"
  | "ready"
  | "guess"
  | "reveal"
  | "results";

// The title is NOT in here, it is only sent at the reveal
export type Round = {
  index: number;
  total: number;
  videoId: string;
  start: number;
  length: number;
  ownerId: string;
};
export type Reveal = { title: string; ownerName: string };

export type RecapSong = { videoId: string; title: string; start: number };
export type RecapEntry = {
  ownerId: string;
  ownerName: string;
  songs: RecapSong[];
};

export type Mix = {
  id: number;
  songs: (RecapSong & { owner: string; at: number; secs: number })[];
};

export type GameState = {
  phase: Phase;
  countdown: number;
  timeLeft: number;
  round: Round | null;
  reveal: Reveal | null;
  solved: string[];
  gained: Record<string, number>;
  scores: Record<string, number>;
  streaks: Record<string, number>;
  recap: RecapEntry[];
  paused: boolean;
  mashup: Mix | null;
  history: Record<string, number>[];
  picked: Record<string, number>;
};
export type Feedback = {
  round: number;
  correct: boolean;
  points: number;
  perfect: boolean;
  n: number;
};

export type ChatMessage = {
  id: string;
  playerId: string;
  name: string;
  text: string;
  time: number;
};

export type Live = {
  round: number;
  texts: Record<string, string>;
  wrong: Record<string, number>;
  hidden: Record<string, boolean>;
};

type GuessResult = {
  type: "guessResult";
  round: number;
  correct: boolean;
  points: number;
  perfect: boolean;
};

export const REACTIONS = [
  "🔥",
  "😂",
  "😍",
  "🤯",
  "💀",
  "👎",
  "👏",
  "😭",
  "🤔",
  "🤮",
];
export type Reaction = { id: number; emoji: string; name: string; x: number };

type Message =
  | { type: "join"; name: string }
  | { type: "players"; players: Player[] }
  | { type: "game"; game: GameState }
  | { type: "songs"; songs: Song[] }
  | { type: "guess"; text: string; hidden: boolean }
  | { type: "say"; text: string }
  | { type: "chat"; message: ChatMessage }
  | { type: "chatHistory"; messages: ChatMessage[] }
  | { type: "typing"; text: string; hidden: boolean }
  | { type: "live"; live: Live }
  | { type: "react"; emoji: string }
  | { type: "reaction"; emoji: string; name: string }
  | GuessResult
  | { type: "kicked" };

const toFeedback = (m: GuessResult): Feedback => ({
  round: m.round,
  correct: m.correct,
  points: m.points,
  perfect: m.perfect,
  n: Date.now(),
});

const PREFIX = "guessthesong-";
export const SONGS_REQUIRED = 3;
export const PICK_SECONDS = 5 * 60;
export const GUESS_SECONDS = 75;
export const REVEAL_SECONDS = 10;
export const MAX_CHAT_LENGTH = 200;
const CHAT_HISTORY = 100;
const CHAT_BURST = 5;
const CHAT_WINDOW_MS = 5000;
const WRONG_FLASH_MS = 1200;
const GIF_MESSAGE =
  /^(https:\/\/([a-z0-9-]+\.)*(giphy|tenor)\.com\/\S+|data:image\/(gif|webp|png);base64,[A-Za-z0-9+/=]+)$/i;
const MAX_GIF_LENGTH = 2_000_000;

const INITIAL_GAME: GameState = {
  phase: "lobby",
  countdown: 0,
  timeLeft: 0,
  round: null,
  reveal: null,
  solved: [],
  gained: {},
  scores: {},
  streaks: {},
  recap: [],
  paused: false,
  mashup: null,
  history: [],
  picked: {},
};

type QueueItem = { ownerId: string; ownerName: string; song: Song };

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
const readJson = <T>(key: string): T | null => {
  try {
    const s = sessionStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
};
const writeJson = (key: string, value: unknown) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full, ignore */
  }
};

const playerToken = (code: string) => {
  const key = `gts-${code}-token`;
  let t = sessionStorage.getItem(key);
  if (!t) {
    t = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(key, t);
  }
  return t;
};

// call this from your "Leave lobby" button, so the old lobby isn't resumed
export function forgetLobby(code: string) {
  ["host", "token", "joined"].forEach((k) =>
    sessionStorage.removeItem(`gts-${code}-${k}`),
  );
}

type Snapshot = {
  list: Player[];
  current: GameState;
  queue: QueueItem[];
  roundIndex: number;
  songs: [string, Song[]][];
  names: [string, string][];
  chatLog: ChatMessage[];
};

export function useLobby(code: string, isHost: boolean, username: string) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [game, setGameState] = useState<GameState>(INITIAL_GAME);
  const [myId, setMyId] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<
    "connecting" | "reconnecting" | "connected" | "error"
  >("connecting");
  const [attempt, setAttempt] = useState(0);
  const retries = useRef(0);
  const [live, setLive] = useState<Live | null>(null);
  const typingRef = useRef<((text: string, hidden: boolean) => void) | null>(
    null,
  );
  const [error, setError] = useState("");

  const connectionsRef = useRef<Map<string, DataConnection>>(new Map());
  const startRef = useRef<(() => void) | null>(null);
  const submitRef = useRef<((songs: Song[]) => void) | null>(null);
  const guessRef = useRef<((text: string, hidden: boolean) => void) | null>(
    null,
  );
  const replayRef = useRef<(() => void) | null>(null);
  const chatRef = useRef<((text: string) => void) | null>(null);

  const fellBack = useRef(false);

  const pauseRef = useRef<(() => void) | null>(null);

  const mashupRef = useRef<((mix: Mix | null) => void) | null>(null);

  const beginRef = useRef<(() => void) | null>(null);

  const [reactions, setReactions] = useState<Reaction[]>([]);
  const reactionId = useRef(0);
  const reactRef = useRef<((emoji: string) => void) | null>(null);

  const addReaction = (emoji: string, name: string) => {
    const id = reactionId.current++;
    const x = 8 + Math.random() * 84;
    setReactions((r) => [...r, { id, emoji, name, x }].slice(-30));
    setTimeout(
      () => setReactions((r) => r.filter((item) => item.id !== id)),
      2600,
    );
  };

  useEffect(() => {
    if (!username) return;

    setStatus("connecting");
    setError("");
    setGameState(INITIAL_GAME);
    setFeedback(null);
    setMessages([]);
    setLive(null);
    const timeouts: ReturnType<typeof setTimeout>[] = [];
    const fail = (message: string) => {
      setError(message);
      setStatus("error");
    };

    let peer: Peer;
    let timer: ReturnType<typeof setInterval> | undefined;

    if (isHost) {
      peer = new Peer(PREFIX + code);
      const connections = connectionsRef.current;
      const snapKey = `gts-${code}-host`;
      const saved = readJson<Snapshot>(snapKey);

      const songsByPlayer = new Map<string, Song[]>(saved?.songs ?? []);
      const names = new Map<string, string>(saved?.names ?? []);
      let list: Player[] = saved?.list ?? [];
      let current: GameState = { ...INITIAL_GAME, ...(saved?.current ?? {}) };
      let queue: QueueItem[] = saved?.queue ?? [];
      let roundIndex = saved?.roundIndex ?? -1;
      let chatLog: ChatMessage[] = saved?.chatLog ?? [];
      let hostId = "";
      let liveData: Live = {
        round: roundIndex,
        texts: {},
        wrong: {},
        hidden: {},
      };
      let chatCounter = 0;
      const chatTimes = new Map<string, number[]>();

      const save = () => {
        const snap: Snapshot = {
          list,
          current,
          queue,
          roundIndex,
          songs: [...songsByPlayer],
          names: [...names],
          chatLog: chatLog.filter((m) => m.text.length < 2000).slice(-50),
        };
        writeJson(snapKey, snap);
      };

      const broadcast = () => {
        setPlayers(list);
        connections.forEach((c) => {
          if (c.open) c.send({ type: "players", players: list } as Message);
        });
        save();
      };

      // change part of the game state and send it to everybody
      const publish = (patch: Partial<GameState>) => {
        current = { ...current, ...patch };
        setGameState(current);
        connections.forEach((c) => {
          if (c.open) c.send({ type: "game", game: current } as Message);
        });
        save();
      };

      const reply = (playerId: string, msg: GuessResult) => {
        if (playerId === hostId) {
          setFeedback(toFeedback(msg));
          return;
        }
        const c = connections.get(playerId);
        if (c?.open) c.send(msg);
      };

      /* ---------- chat ---------- */

      // The host decides the sender's name from the player list, so nobody can
      // write as somebody else. No chat while a song plays, so nobody can
      // type the answer.
      const addChat = (playerId: string, raw: string) => {
        if (current.phase === "guess") return;

        const player = list.find((p) => p.id === playerId);
        if (!player) return;

        const trimmed = String(raw).trim();
        const isGif =
          trimmed.length <= MAX_GIF_LENGTH && GIF_MESSAGE.test(trimmed);
        const text = isGif
          ? trimmed
          : String(raw).replace(/\s+/g, " ").trim().slice(0, MAX_CHAT_LENGTH);
        if (!text) return;

        // slow down spam
        const now = Date.now();
        const recent = (chatTimes.get(playerId) ?? []).filter(
          (t) => now - t < CHAT_WINDOW_MS,
        );
        if (recent.length >= CHAT_BURST) return;
        chatTimes.set(playerId, [...recent, now]);

        const message: ChatMessage = {
          id: `${now}-${chatCounter++}`,
          playerId,
          name: player.name,
          text,
          time: now,
        };
        chatLog = [...chatLog, message].slice(-CHAT_HISTORY);
        setMessages(chatLog);
        connections.forEach((c) => {
          if (c.open) c.send({ type: "chat", message } as Message);
        });
        save();
      };

      const lastReaction = new Map<string, number>();

      const handleReaction = (playerId: string, emoji: string) => {
        if (!["guess", "reveal", "results"].includes(current.phase)) return;
        const player = list.find((p) => p.id === playerId);
        if (!player || !REACTIONS.includes(emoji)) return;

        // slow down spam
        const now = Date.now();
        if (now - (lastReaction.get(playerId) ?? 0) < 300) return;
        lastReaction.set(playerId, now);

        addReaction(emoji, player.name);
        connections.forEach((c) => {
          if (c.open)
            c.send({ type: "reaction", emoji, name: player.name } as Message);
        });
      };

      /* ---------- live typing ---------- */

      // Only the song owner and players who already found it get this.
      // Players still guessing never receive it, so nobody can copy an answer.
      const isSpectator = (playerId: string) => {
        const item = queue[roundIndex];
        return (
          !!item &&
          (item.ownerId === playerId || current.solved.includes(playerId))
        );
      };

      const sendLive = () => {
        setLive(liveData);
        connections.forEach((c, id) => {
          if (c.open && isSpectator(id)) {
            c.send({ type: "live", live: liveData } as Message);
          }
        });
      };

      const resetLive = () => {
        liveData = { round: roundIndex, texts: {}, wrong: {}, hidden: {} };
        sendLive();
      };

      const handleTyping = (playerId: string, raw: string, hidden: boolean) => {
        const item = queue[roundIndex];
        if (current.phase !== "guess" || !item || playerId === item.ownerId)
          return;
        if (current.solved.includes(playerId)) return;

        liveData = {
          ...liveData,
          texts: {
            ...liveData.texts,
            [playerId]: hidden ? "" : raw.slice(0, 100),
          },
          hidden: { ...liveData.hidden, [playerId]: hidden },
        };
        sendLive();
      };

      /* ---------- guessing rounds ---------- */

      const nextRound = () => {
        clearInterval(timer);
        roundIndex += 1;

        if (roundIndex >= queue.length) {
          // group the played songs by owner
          const byOwner = new Map<string, RecapEntry>();
          for (const item of queue) {
            const entry = byOwner.get(item.ownerId) ?? {
              ownerId: item.ownerId,
              ownerName: item.ownerName,
              songs: [],
            };
            entry.songs.push({
              videoId: item.song.videoId,
              title: item.song.title,
              start: item.song.start,
            });
            byOwner.set(item.ownerId, entry);
          }

          publish({
            phase: "results",
            round: null,
            reveal: null,
            solved: [],
            gained: {},
            timeLeft: 0,
            recap: [...byOwner.values()],
          });
          return;
        }

        const item = queue[roundIndex];
        let left = GUESS_SECONDS;
        publish({
          phase: "guess",
          timeLeft: left,
          solved: [],
          gained: {},
          reveal: null,
          round: {
            index: roundIndex,
            total: queue.length,
            videoId: item.song.videoId,
            start: item.song.start,
            length: item.song.length,
            ownerId: item.ownerId,
          },
        });
        resetLive();
        timer = setInterval(() => {
          if (current.paused) return;

          left -= 1;
          if (left > 0) publish({ timeLeft: left });
          else endRound();
        }, 1000);
      };

      const endRound = () => {
        clearInterval(timer);
        const item = queue[roundIndex];
        if (!item) return;

        const streaks = { ...current.streaks };
        list.forEach((p) => {
          if (p.id !== item.ownerId && !current.solved.includes(p.id)) {
            streaks[p.id] = 0;
          }
        });

        let left = REVEAL_SECONDS;
        publish({
          phase: "reveal",
          timeLeft: left,
          streaks,
          reveal: { title: item.song.title, ownerName: item.ownerName },
          history: [...current.history, current.scores],
        });
        timer = setInterval(() => {
          if (current.paused) return;
          left -= 1;
          if (left > 0) publish({ timeLeft: left });
          else nextRound();
        }, 1000);
      };

      // everybody (except the owner) found it -> no need to wait
      const checkRoundDone = () => {
        const item = queue[roundIndex];
        if (current.phase !== "guess" || !item) return;
        const guessers = list.filter((p) => p.id !== item.ownerId);
        if (
          guessers.length > 0 &&
          guessers.every((p) => current.solved.includes(p.id))
        ) {
          endRound();
        }
      };

      const handleGuess = (playerId: string, text: string, hidden: boolean) => {
        const item = queue[roundIndex];
        if (current.phase !== "guess" || !item || playerId === item.ownerId)
          return;
        if (current.solved.includes(playerId)) return;

        const match = matchGuess(text, item.song.title);
        const { quality } = match;

        if (quality === 0) {
          reply(playerId, {
            type: "guessResult",
            round: roundIndex,
            correct: false,
            points: 0,
            perfect: false,
          });

          // the people watching see this guess flash red, then it clears
          liveData = {
            ...liveData,
            texts: { ...liveData.texts, [playerId]: hidden ? "" : text },
            wrong: {
              ...liveData.wrong,
              [playerId]: (liveData.wrong[playerId] ?? 0) + 1,
            },
          };
          sendLive();
          const wrongRound = roundIndex;
          timeouts.push(
            setTimeout(() => {
              if (wrongRound !== roundIndex) return;
              if (!hidden && liveData.texts[playerId] !== text) return;
              liveData = {
                ...liveData,
                texts: { ...liveData.texts, [playerId]: "" },
              };
              sendLive();
            }, WRONG_FLASH_MS),
          );
          return;
        }

        const points = calcPoints(
          match,
          current.timeLeft,
          GUESS_SECONDS,
          current.solved.length === 0,
        );

        publish({
          solved: [...current.solved, playerId],
          gained: { ...current.gained, [playerId]: points },
          scores: {
            ...current.scores,
            [playerId]: (current.scores[playerId] ?? 0) + points,
          },
          streaks: {
            ...current.streaks,
            [playerId]: (current.streaks[playerId] ?? 0) + 1,
          },
        });

        liveData = {
          ...liveData,
          texts: { ...liveData.texts, [playerId]: "" },
        };
        sendLive();

        reply(playerId, {
          type: "guessResult",
          round: roundIndex,
          correct: true,
          points,
          perfect: quality >= 0.95,
        });
        checkRoundDone();
      };

      const startGuessing = () => {
        clearInterval(timer);

        // random player order (decided once), and each player's songs in random order
        const lanes = shuffle(
          [...songsByPlayer.entries()].map(([ownerId, songs]) => ({
            ownerId,
            ownerName: names.get(ownerId) ?? "Player",
            songs: shuffle([...songs]),
          })),
        );

        // one song from each player in turn, then start again, until all are used
        queue = [];
        const most = Math.max(0, ...lanes.map((lane) => lane.songs.length));
        for (let i = 0; i < most; i++) {
          for (const lane of lanes) {
            const song = lane.songs[i];
            if (song) {
              queue.push({
                ownerId: lane.ownerId,
                ownerName: lane.ownerName,
                song,
              });
            }
          }
        }

        const scores: Record<string, number> = {};
        list.forEach((p) => (scores[p.id] = 0));

        roundIndex = -1;
        publish({
          scores,
          streaks: {},
          solved: [],
          gained: {},
          round: null,
          reveal: null,
          history: [],
        });
        nextRound();
      };

      const finishPick = () => {
        clearInterval(timer);
        publish({ phase: "ready", timeLeft: 0, paused: false });
      };

      /* ---------- pick phase ---------- */

      // Everyone picked their songs -> no need to wait for the timer
      const checkAllDone = () => {
        if (current.paused || current.phase !== "pick" || list.length === 0)
          return;
        const allDone = list.every(
          (p) => (songsByPlayer.get(p.id)?.length ?? 0) >= SONGS_REQUIRED,
        );
        if (allDone) finishPick();
      };

      const saveSongs = (playerId: string, songs: Song[]) => {
        songsByPlayer.set(playerId, songs);
        publish({ picked: { ...current.picked, [playerId]: songs.length } });
        checkAllDone();
      };

      const startPick = () => {
        let left = PICK_SECONDS;
        publish({ phase: "pick", countdown: 0, timeLeft: left });

        timer = setInterval(() => {
          if (current.paused) return;
          left -= 1;
          if (left > 0) publish({ timeLeft: left });
          else finishPick();
        }, 1000);
      };

      startRef.current = () => {
        if (list.length < 2 || current.phase !== "lobby") return;

        let n = 3;
        publish({ phase: "countdown", countdown: n });

        timer = setInterval(() => {
          n -= 1;
          if (n > 0) {
            publish({ countdown: n });
          } else {
            clearInterval(timer);
            startPick();
          }
        }, 1000);
      };

      const runTimer = (left: number, onEnd: () => void) => {
        clearInterval(timer);
        timer = setInterval(() => {
          if (current.paused) return;
          left -= 1;
          if (left > 0) publish({ timeLeft: left });
          else onEnd();
        }, 1000);
      };

      const resume = () => {
        if (current.phase === "countdown")
          publish({ phase: "lobby", countdown: 0 });
        if (current.phase === "pick") runTimer(current.timeLeft, finishPick);
        if (current.phase === "guess") runTimer(current.timeLeft, endRound);
        if (current.phase === "reveal") runTimer(current.timeLeft, nextRound);

        timeouts.push(
          setTimeout(() => {
            list = list.filter((p) => p.isHost || connections.get(p.id)?.open);
            broadcast();
            checkAllDone();
            checkRoundDone();
          }, 20000),
        );
      };

      // the host picks songs, guesses and chats too
      submitRef.current = (songs) => saveSongs(hostId, songs);
      guessRef.current = (text, hidden) => handleGuess(hostId, text, hidden);
      typingRef.current = (text, hidden) => handleTyping(hostId, text, hidden);
      chatRef.current = (text) => addChat(hostId, text);
      reactRef.current = (emoji) => handleReaction(hostId, emoji);
      replayRef.current = () => {
        if (current.phase !== "results") return;
        clearInterval(timer);
        songsByPlayer.clear();
        queue = [];
        roundIndex = -1;
        setFeedback(null);
        publish({ ...INITIAL_GAME });
        liveData = { round: -1, texts: {}, wrong: {}, hidden: {} };
        setLive(null);
      };

      pauseRef.current = () => {
        if (!["pick", "guess", "reveal"].includes(current.phase)) return;
        publish({ paused: !current.paused });
        checkAllDone();
      };

      beginRef.current = () => {
        if (current.phase === "ready") startGuessing();
      };

      mashupRef.current = (mix) => {
        if (current.phase === "results") publish({ mashup: mix });
      };

      peer.on("open", (id) => {
        hostId = id;
        retries.current = 0;
        setMyId(id);
        if (!list.some((p) => p.id === id)) {
          list = [{ id, name: username, isHost: true }, ...list];
        }
        names.set(id, username);
        setPlayers(list);
        setGameState(current);
        setMessages(chatLog);
        setStatus("connected");
        if (saved) resume();
      });

      peer.on("connection", (conn) => {
        connections.set(conn.peer, conn);

        conn.on("data", (data) => {
          const msg = data as Message;
          if (msg.type === "join") {
            const name = cleanName(msg.name) || defaultName();
            names.set(conn.peer, name);
            list = [
              ...list.filter((p) => p.id !== conn.peer),
              { id: conn.peer, name, isHost: false },
            ];
            broadcast();
            conn.send({ type: "game", game: current } as Message);
            // a player who joins late gets the chat so far
            conn.send({ type: "chatHistory", messages: chatLog } as Message);
          }
          if (msg.type === "songs") {
            saveSongs(conn.peer, msg.songs.slice(0, SONGS_REQUIRED));
          }
          if (msg.type === "guess") {
            handleGuess(
              conn.peer,
              String(msg.text).slice(0, 100),
              !!msg.hidden,
            );
          }
          if (msg.type === "say") {
            addChat(conn.peer, msg.text);
          }
          if (msg.type === "typing") {
            handleTyping(conn.peer, String(msg.text), !!msg.hidden);
          }
          if (msg.type === "react") handleReaction(conn.peer, msg.emoji);
        });

        conn.on("close", () => {
          if (connections.get(conn.peer) !== conn) return; // a newer connection replaced it
          connections.delete(conn.peer);
          chatTimes.delete(conn.peer);
          list = list.filter((p) => p.id !== conn.peer);
          broadcast();
          checkAllDone();
          checkRoundDone();
        });
      });

      peer.on("error", (err) => {
        if (err.type === "unavailable-id") {
          if (retries.current < 4) {
            // maybe the old registration is just about to expire
            retries.current += 1;
            timeouts.push(setTimeout(() => setAttempt((a) => a + 1), 1500));
          } else if (!fellBack.current) {
            // still taken: join with a new identity instead of failing
            fellBack.current = true;
            sessionStorage.removeItem(`gts-${code}-token`);
            setAttempt((a) => a + 1);
          } else {
            fail("Couldn't join the lobby. Try again in a few seconds.");
          }
        }
      });
    } else {
      const token = playerToken(code);
      const joinedKey = `gts-${code}-joined`;
      let kicked = false;
      let tries = 0;
      let conn: DataConnection | null = null;

      // stable id: the host recognizes you when you come back
      peer = new Peer(`${PREFIX}${code}-p-${token}`);

      timeouts.push(
        setTimeout(() => {
          if (peer.open) return;
          if (retries.current < 3) {
            retries.current += 1;
            setAttempt((a) => a + 1);
          } else {
            fail("Couldn't reach the server. Refresh the page and try again.");
          }
        }, 10000),
      );

      const retry = () => {
        if (kicked) return;
        setStatus("reconnecting");
        if (tries++ >= 30) {
          fail("The host left the lobby.");
          return;
        }
        timeouts.push(setTimeout(connect, 2000));
      };

      const connect = () => {
        if (kicked || peer.destroyed) return;
        const c = peer.connect(PREFIX + code, { reliable: true });
        conn = c;

        timeouts.push(
          setTimeout(() => {
            if (c.open || conn !== c) return;
            conn = null;
            c.close();
            retry();
          }, 8000),
        );

        c.on("open", () => {
          tries = 0;
          sessionStorage.setItem(joinedKey, "1");
          c.send({ type: "join", name: username } as Message);
          setStatus("connected");
        });

        c.on("data", (data) => {
          const msg = data as Message;
          if (msg.type === "players") setPlayers(msg.players);
          if (msg.type === "game") {
            setGameState(msg.game);
            if (msg.game.phase === "lobby" || msg.game.phase === "pick") {
              setFeedback(null);
              setLive(null);
            }
          }
          if (msg.type === "live") setLive(msg.live);
          if (msg.type === "guessResult") setFeedback(toFeedback(msg));
          if (msg.type === "chat") {
            setMessages((prev) => [...prev, msg.message].slice(-CHAT_HISTORY));
          }
          if (msg.type === "chatHistory") setMessages(msg.messages);
          if (msg.type === "kicked") {
            kicked = true;
            forgetLobby(code);
            fail("You were removed from the lobby by the leader.");
          }
          if (msg.type === "reaction") addReaction(msg.emoji, msg.name);
        });

        c.on("close", () => {
          if (conn !== c) return; // an old connection, already replaced
          retry();
        });
      };

      const send = (m: Message) => {
        if (conn?.open) conn.send(m);
      };
      submitRef.current = (songs) => send({ type: "songs", songs });
      typingRef.current = (text, hidden) =>
        send({ type: "typing", text, hidden });
      guessRef.current = (text, hidden) =>
        send({ type: "guess", text, hidden });
      chatRef.current = (text) => send({ type: "say", text });
      reactRef.current = (emoji) => send({ type: "react", emoji });

      peer.on("open", (id) => {
        retries.current = 0;
        fellBack.current = false;
        setMyId(id);
        connect();
      });

      // lost the signaling server (wifi blip): reconnect instead of dying
      peer.on("disconnected", () => {
        if (!peer.destroyed) peer.reconnect();
      });

      peer.on("error", (err) => {
        if (err.type === "unavailable-id") {
          // old tab still registered after a refresh
          if (retries.current < 10) {
            retries.current += 1;
            timeouts.push(setTimeout(() => setAttempt((a) => a + 1), 1500));
          } else {
            fail("You're already connected to this lobby in another tab.");
          }
        } else if (err.type === "peer-unavailable") {
          // the host may just be refreshing: keep trying if we were already in
          if (sessionStorage.getItem(joinedKey)) retry();
          else fail("Lobby not found. Check the code and try again.");
        } else {
          fail("Connection problem: " + err.type);
        }
      });
    }

    return () => {
      clearInterval(timer);
      startRef.current = null;
      submitRef.current = null;
      guessRef.current = null;
      replayRef.current = null;
      chatRef.current = null;
      timeouts.forEach(clearTimeout);
      typingRef.current = null;
      connectionsRef.current.clear();
      beginRef.current = null;
      reactRef.current = null;
      peer.destroy();
    };
  }, [code, isHost, username, attempt]);

  const kick = (playerId: string) => {
    const conn = connectionsRef.current.get(playerId);
    if (!conn) return;
    if (conn.open) conn.send({ type: "kicked" } as Message);
    setTimeout(() => conn.close(), 200);
  };

  // Needs at least 2 players
  const startGame = () => startRef.current?.();

  // Call this every time the player confirms a song (sends the full list)
  const submitSongs = (songs: Song[]) => submitRef.current?.(songs);

  const submitGuess = (text: string, hidden: boolean) =>
    guessRef.current?.(text, hidden);
  const sendTyping = (text: string, hidden: boolean) =>
    typingRef.current?.(text, hidden);

  const replay = () => replayRef.current?.();

  const sendChat = (text: string) => chatRef.current?.(text);

  const togglePause = () => pauseRef.current?.();
  const startGuessRound = () => beginRef.current?.();
  const setMashup = (mix: Mix | null) => mashupRef.current?.(mix);

  const sendReaction = (emoji: string) => reactRef.current?.(emoji);

  return {
    players,
    status,
    error,
    kick,
    game,
    startGame,
    submitSongs,
    submitGuess,
    feedback,
    myId,
    replay,
    messages,
    sendChat,
    live,
    sendTyping,
    togglePause,
    startGuessRound,
    setMashup,
    reactions,
    sendReaction,
  };
}
