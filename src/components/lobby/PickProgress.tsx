import { SONGS_REQUIRED, type Player } from "../hooks/useLobby";
import "./PickProgress.css";

type Props = {
  players: Player[];
  picked: Record<string, number>;
};

export default function PickProgress({ players, picked }: Props) {
  return (
    <ul className="pick-progress">
      {players.map((p) => {
        const count = picked?.[p.id] ?? 0;
        const done = count >= SONGS_REQUIRED;
        return (
          <li key={p.id} className={done ? "done" : ""}>
            <span className="pick-progress-name">{p.name}</span>
            <b>
              {done ? "✓ " : ""}
              {count}/{SONGS_REQUIRED}
            </b>
          </li>
        );
      })}
    </ul>
  );
}
