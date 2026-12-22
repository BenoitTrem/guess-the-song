import { REACTIONS, type Reaction } from "../hooks/useLobby";
import "./Reactions.css";

type Props = {
  reactions: Reaction[];
  onReact: (emoji: string) => void;
};

export default function Reactions({ reactions, onReact }: Props) {
  return (
    <>
      <div className="react-layer" aria-hidden="true">
        {reactions.map((r) => (
          <span key={r.id} className="react-float" style={{ left: `${r.x}%` }}>
            <b>{r.emoji}</b>
            <small>{r.name}</small>
          </span>
        ))}
      </div>
      <div className="react-bar">
        {REACTIONS.map((e) => (
          <button key={e} type="button" onClick={() => onReact(e)}>
            {e}
          </button>
        ))}
      </div>
    </>
  );
}
