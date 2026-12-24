import { useState, useEffect } from "react";
import {
  useParams,
  useLocation,
  Navigate,
  useNavigate,
} from "react-router-dom";
import { useUsername } from "../hooks/useUsername";
import CopyField from "./CopyField";
import ConfirmModal from "./ConfirmModal";
import Countdown from "./Countdown";
import PickPage from "./PickPage";
import GuessPage from "./GuessPage";
import "./Lobby.css";
import VolumeSlider from "./VolumeSlider";
import Chat from "./Chat";
import { Crown } from "lucide-react";
import { useLobby, forgetLobby } from "../hooks/useLobby";
import SongRecap from "./SongRecap";
import Mashup from "./Mashup";
import Reactions from "./Reactions";
import PickProgress from "./PickProgress";

export default function Lobby() {
  const { code } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const isHost = state?.isHost === true;
  const { username } = useUsername();
  const [showQuitModalHost, setShowQuitModalHost] = useState(false);
  const [showQuitModalClient, setShowQuitModalClient] = useState(false);

  const [ready, setReady] = useState(
    isHost || !!navigator.userActivation?.hasBeenActive,
  );

  useEffect(() => {
    let armed = false;

    const arm = () => {
      if (armed) return;
      armed = true;
      window.history.pushState(window.history.state, "", window.location.href);
    };

    const onPopState = () => {
      if (armed) window.history.go(1);
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    if (navigator.userActivation?.hasBeenActive) {
      arm();
    } else {
      window.addEventListener("pointerup", arm, { once: true });
      window.addEventListener("keydown", arm, { once: true });
    }

    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      window.removeEventListener("pointerup", arm);
      window.removeEventListener("keydown", arm);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  const {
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
    setMashup,
    startGuessRound,
    reactions,
    sendReaction,
  } = useLobby(code!, isHost, ready ? username : "");

  if (!username) return <Navigate to="/" replace />;

  if (!ready) {
    return (
      <section className="card lobby">
        <h2>Join the lobby</h2>
        <button className="start-btn" onClick={() => setReady(true)}>
          Join game
        </button>
      </section>
    );
  }

  const sorted = [...players].sort(
    (a, b) => Number(b.isHost) - Number(a.isHost),
  );
  const canStart = players.length > 1;

  const handleQuit = () => {
    if (isHost && players.length > 1) setShowQuitModalHost(true);
    else setShowQuitModalClient(true);
  };

  const pauseButton = isHost ? (
    <button type="button" className="secondary btn-pause" onClick={togglePause}>
      {game.paused ? "Resume" : "Pause"}
    </button>
  ) : game.paused ? (
    <span className="paused-msg" role="status">
      Game paused
    </span>
  ) : null;

  return (
    <section className="card lobby">
      {game.phase === "lobby" && <h2>Lobby</h2>}

      {status === "connecting" && <p>Connecting...</p>}
      {status === "reconnecting" && (
        <p className="hint">Connection lost. Reconnecting...</p>
      )}
      {status === "error" && (
        <>
          <p className="error">{error}</p>
          <div className="center">
            <button
              className="button btn-error"
              onClick={() => {
                forgetLobby(code!);
                window.location.href = "/";
              }}
            >
              Back to home
            </button>
          </div>
        </>
      )}

      {(status === "connected" || status === "reconnecting") && (
        <>
          {(game.phase === "pick" ||
            game.phase === "guess" ||
            game.phase === "reveal") && <VolumeSlider />}
          {(game.phase === "lobby" || game.phase === "countdown") && (
            <>
              {isHost && (
                <>
                  <CopyField label="Lobby code" value={code!} />
                  <CopyField
                    label="Invite link"
                    value={`${window.location.origin}/#/lobby/${code}`}
                  />
                </>
              )}

              <h3 className="player-h">Players ({players.length})</h3>
              <ul className="players">
                {sorted.map((p) => (
                  <li key={p.id}>
                    {p.isHost && (
                      <span className="crown">
                        <Crown size={18} />
                      </span>
                    )}
                    <span className="name">{p.name}</span>
                    {p.isHost && <span className="badge">Leader</span>}
                    {isHost && !p.isHost && (
                      <button className="kick-btn" onClick={() => kick(p.id)}>
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {isHost ? (
                <>
                  <button
                    className="start-btn"
                    onClick={startGame}
                    disabled={!canStart || game.phase !== "lobby"}
                  >
                    Start game
                  </button>
                  {!canStart && (
                    <p className="hint">
                      You need at least 2 players to start.
                    </p>
                  )}
                </>
              ) : (
                <p className="hint">
                  Waiting for the leader to start the game...
                </p>
              )}
            </>
          )}

          {(game.phase === "pick" || game.phase === "ready") && (
            <PickProgress players={players} picked={game.picked} />
          )}

          {game.phase === "pick" && (
            <PickPage
              timeLeft={game.timeLeft}
              onSongsChange={submitSongs}
              pauseButton={pauseButton}
            />
          )}
          {game.phase === "ready" && (
            <>
              <h2>All set!</h2>
              {isHost ? (
                <button className="start-btn" onClick={startGuessRound}>
                  Start guessing
                </button>
              ) : (
                <p className="hint" role="status">
                  Waiting on {players.find((p) => p.isHost)?.name ?? "the host"}{" "}
                  to start...
                </p>
              )}
            </>
          )}
          {(game.phase === "guess" ||
            game.phase === "reveal" ||
            game.phase === "results") && (
            <GuessPage
              game={game}
              players={players}
              myId={myId}
              feedback={feedback}
              onGuess={submitGuess}
              isHost={isHost}
              onReplay={replay}
              live={live}
              onTyping={sendTyping}
              pauseButton={pauseButton}
            />
          )}

          {game.phase === "results" && (
            <Mashup
              recap={game.recap}
              mix={game.mashup}
              isHost={isHost}
              onChange={setMashup}
            />
          )}
          {game.phase === "results" && <SongRecap recap={game.recap} />}
          {(game.phase === "guess" ||
            game.phase === "reveal" ||
            game.phase === "results") && (
            <Reactions reactions={reactions} onReact={sendReaction} />
          )}
          <Chat
            messages={messages}
            myId={myId}
            onSend={sendChat}
            paused={game.phase === "guess"}
          />
          <button className="quit-btn" onClick={handleQuit}>
            Quit lobby
          </button>

          {game.phase === "countdown" && <Countdown value={game.countdown} />}
        </>
      )}

      {showQuitModalHost && (
        <ConfirmModal
          title="Close the lobby?"
          message="This will remove everyone from the lobby."
          confirmLabel="Close lobby"
          onConfirm={() => {
            forgetLobby(code!);
            navigate("/");
          }}
          onCancel={() => setShowQuitModalHost(false)}
        />
      )}
      {showQuitModalClient && (
        <ConfirmModal
          title="Leave the lobby?"
          message="This will remove you from the lobby."
          confirmLabel="Leave lobby"
          onConfirm={() => {
            forgetLobby(code!);
            navigate("/");
          }}
          onCancel={() => setShowQuitModalClient(false)}
        />
      )}
    </section>
  );
}
