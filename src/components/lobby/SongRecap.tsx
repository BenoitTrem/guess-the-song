import type { RecapEntry } from "../hooks/useLobby";
import "./SongRecap.css";

const formatTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function SongRecap({ recap }: { recap: RecapEntry[] }) {
  if (!recap || recap.length === 0) return null;

  return (
    <div className="recap">
      <h3>Everyone's songs</h3>
      {recap.map((entry) => (
        <div className="recap-player" key={entry.ownerId}>
          <h4>{entry.ownerName}</h4>
          <ul>
            {entry.songs.map((s, i) => (
              <li key={`${s.videoId}-${i}`}>
                <a
                  className="recap-song"
                  href={`https://www.youtube.com/watch?v=${s.videoId}&t=${s.start}s`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    src={`https://i.ytimg.com/vi/${s.videoId}/mqdefault.jpg`}
                    alt=""
                    loading="lazy"
                  />
                  <span>
                    <strong>{s.title}</strong>
                    <small>Clip starts at {formatTime(s.start)}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
