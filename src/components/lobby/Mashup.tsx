import { useEffect, useRef, useState } from "react";
import type { Mix, RecapEntry } from "../hooks/useLobby";
import { loadYouTubeApi } from "../hooks/youtube";
import { getVolume } from "../hooks/volume";
import VolumeSlider from "./VolumeSlider";
import { mashupTitle } from "../hooks/mashupTitle";
import "./Mashup.css";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Props = {
  recap: RecapEntry[];
  mix: Mix | null;
  isHost: boolean;
  onChange: (mix: Mix | null) => void;
};

export default function Mashup({ recap, mix, isHost, onChange }: Props) {
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const decks = useRef<any[]>([]);
  const [ready, setReady] = useState(0);
  const [now, setNow] = useState<Mix["songs"][number] | null>(null);
  const [front, setFront] = useState(0);

  // plays whatever the host started (keep this above the next effect)
  // plays whatever the host started (keep this above the next effect)
  useEffect(() => {
    if (!mix || ready < 2) return;
    let alive = true;

    const until = async (check: () => boolean) => {
      for (let i = 0; i < 80 && alive && !check(); i++) await sleep(100);
      return alive && check();
    };

    // load a song silently and park it at its random spot
    const cue = async (p: any, song: Mix["songs"][number]) => {
      p.mute();
      p.loadVideoById({ videoId: song.videoId });
      const ok = await until(
        () => p.getPlayerState() === 1 && p.getDuration() > 0,
      );
      if (!ok) {
        if (alive) p.pauseVideo();
        return false;
      }
      const from = song.at * Math.max(0, p.getDuration() - song.secs - 1);
      p.seekTo(from, true);
      await sleep(500); // let it buffer
      if (!alive) return false;
      p.pauseVideo();
      return true;
    };

    const run = async () => {
      let old: any = null;
      let deck = 0;
      let pending = cue(decks.current[deck], mix.songs[0]);

      for (let i = 0; i < mix.songs.length; i++) {
        const song = mix.songs[i];
        const following = mix.songs[i + 1];
        const next = decks.current[deck];

        const loaded = await pending;
        if (!alive) return;
        if (!loaded) {
          if (following) pending = cue(next, following);
          continue;
        }

        next.setVolume(0);
        next.unMute();
        next.playVideo();
        await until(() => next.getPlayerState() === 1);
        if (!alive) return;

        setNow(song);
        setFront(deck);

        // quick crossfade
        for (let step = 1; step <= 4; step++) {
          const angle = (step / 4) * (Math.PI / 2);
          next.setVolume(getVolume() * Math.sin(angle));
          old?.setVolume(getVolume() * Math.cos(angle));
          await sleep(75);
          if (!alive) return;
        }
        old?.pauseVideo();

        old = next;
        deck = 1 - deck;
        if (following) pending = cue(decks.current[deck], following);

        const end = Date.now() + song.secs * 1000;
        while (Date.now() < end) {
          next.setVolume(getVolume());
          await sleep(100);
          if (!alive) return;
        }
      }

      old?.pauseVideo();
      if (isHost) onChange(null);
    };
    run();

    return () => {
      alive = false;
      decks.current.forEach((p) => p.pauseVideo?.());
      setNow(null);
    };
  }, [mix?.id, ready]);

  // two players: one plays while the other loads
  useEffect(() => {
    let cancelled = false;
    loadYouTubeApi().then(() => {
      if (cancelled) return;
      decks.current = boxes.current.map((box) => {
        const target = document.createElement("div");
        box!.appendChild(target);
        return new window.YT.Player(target, {
          width: "100%",
          height: "100%",
          playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
          events: { onReady: () => setReady((n) => n + 1) },
        });
      });
    });
    return () => {
      cancelled = true;
      decks.current.forEach((p) => p.destroy?.());
    };
  }, []);

  const start = () => {
    const songs = recap.flatMap((e) =>
      e.songs.map((s) => ({
        ...s,
        owner: e.ownerName,
        at: Math.random(),
        secs: 3 + Math.random() * 2,
      })),
    );
    for (let i = songs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [songs[i], songs[j]] = [songs[j], songs[i]];
    }
    onChange({ id: Date.now(), songs });
  };

  return (
    <div className="mashup">
      {mix && (
        <div key={mix.id} className="mashup-head">
          <p className="mashup-kicker">Introducing the brand new hit</p>
          <h3 className="mashup-title">“{mashupTitle(mix.songs, mix.id)}”</h3>
          <p className="mashup-by">by The Lobby All-Stars</p>
        </div>
      )}

      <div className={`clip-frame mash-frame  ${mix ? "" : "idle"}`}>
        {[0, 1].map((i) => (
          <div
            key={i}
            className={`clip-video mash-deck ${front === i ? "front" : ""}`}
            ref={(el) => {
              boxes.current[i] = el;
            }}
          />
        ))}
      </div>

      {mix && (
        <>
          <p className="mash-title">{now?.title ?? "Loading..."}</p>
          {now && <p className="hint">Picked by {now.owner}</p>}
          <VolumeSlider />
        </>
      )}

      {isHost && (
        <button
          onClick={mix ? () => onChange(null) : start}
          disabled={ready < 2}
        >
          {mix ? "Stop mashup" : "Play mashup"}
        </button>
      )}
    </div>
  );
}
