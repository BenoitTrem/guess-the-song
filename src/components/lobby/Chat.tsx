import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { MAX_CHAT_LENGTH, type ChatMessage } from "../hooks/useLobby";
import "./Chat.css";

type Props = {
  messages: ChatMessage[];
  myId: string;
  onSend: (text: string) => void;
  paused: boolean; // no chat while a song plays, so nobody types the answer
};

// the same player always gets the same color
const hue = (id: string) => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
};

const clock = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const GIPHY_KEY = import.meta.env.VITE_GIPHY_KEY as string;
const GIF_HOSTS = ["giphy.com", "tenor.com"];
const DATA_GIF = /^data:image\/(gif|webp|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_FILE_BYTES = 1_500_000;

const gifUrl = (text: string): string | null => {
  const t = text.trim();
  if (DATA_GIF.test(t)) return t;
  try {
    const u = new URL(t);
    if (u.protocol !== "https:") return null;
    const okHost = GIF_HOSTS.some(
      (h) => u.hostname === h || u.hostname.endsWith("." + h),
    );
    return okHost && /\.(gif|webp)$/i.test(u.pathname) ? u.toString() : null;
  } catch {
    return null;
  }
};

const readAsDataUrl = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

export default function Chat({ messages, myId, onSend, paused }: Props) {
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const search = async () => {
    if (!query.trim()) return;
    (document.activeElement as HTMLElement | null)?.blur();
    try {
      const r = await fetch(
        `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(query)}&limit=12&rating=g`,
      );
      const j = await r.json();
      setResults(j.data.map((g: any) => g.images.fixed_height.url as string));
      setNotice("");
    } catch {
      setNotice("Couldn't load GIFs.");
    }
  };

  const pick = (url: string) => {
    if (!gifUrl(url)) return; // same allowlist as before
    setAttachment(url);
    setPicking(false);
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const cd = e.clipboardData;
    const plain = cd.getData("text/plain").trim();
    const htmlSrc = cd
      .getData("text/html")
      .match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
    const file =
      [...cd.items]
        .filter((i) => i.kind === "file")
        .map((i) => i.getAsFile())
        .find((f) => f && f.type.startsWith("image/")) ?? null;

    const url = [plain, htmlSrc].find((s) => s && gifUrl(s));
    if (url) {
      e.preventDefault();
      setNotice("");
      setAttachment(url);
      return;
    }

    if (file) {
      e.preventDefault();
      if (file.size > MAX_FILE_BYTES) {
        setNotice("That GIF is too big (max 1.5 MB).");
        return;
      }
      setNotice("");
      readAsDataUrl(file).then(setAttachment);
      return;
    }

    if (!plain || htmlSrc || cd.types.includes("Files")) {
      e.preventDefault();
      setNotice("Couldn't use that GIF. Try copying the GIF link instead.");
    }
  };

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickToBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = () => {
    const t = text.trim();
    if ((!t && !attachment) || paused) return;
    if (t.length > MAX_CHAT_LENGTH) return;
    stickToBottom.current = true;
    if (attachment) onSend(attachment);
    if (t) onSend(t);
    setAttachment(null);
    setText("");
  };

  return (
    <aside className="chat">
      <h3 className="chat-title">Chat</h3>

      <div className="chat-list" ref={listRef} onScroll={onScroll}>
        {messages.length === 0 && (
          <p className="chat-empty">No messages yet. Say hi!</p>
        )}

        {messages.map((m) => {
          const gif = gifUrl(m.text);
          return (
            <div
              key={m.id}
              className={`chat-msg ${m.playerId === myId ? "mine" : ""}`}
            >
              <div className="chat-meta">
                <span
                  className="chat-name"
                  style={{ color: `hsl(${hue(m.playerId)} 80% 72%)` }}
                >
                  {m.name}
                </span>
                <span className="chat-time">{clock(m.time)}</span>
              </div>
              {gif ? (
                <img
                  className="chat-gif"
                  src={gif}
                  alt="GIF"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onLoad={() => {
                    const el = listRef.current;
                    if (el && stickToBottom.current)
                      el.scrollTop = el.scrollHeight;
                  }}
                />
              ) : (
                <p className="chat-text">{m.text}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="chat-form">
        {picking && (
          <div className="gif-picker">
            <form
              className="gif-search"
              onSubmit={(e) => {
                e.preventDefault();
                search();
              }}
            >
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search GIFs"
                aria-label="Search GIFs"
              />
              <button type="submit" disabled={!query.trim()}>
                Search
              </button>
            </form>
            <div className="gif-grid">
              {results.map((u) => (
                <img key={u} src={u} alt="" onClick={() => pick(u)} />
              ))}
            </div>
          </div>
        )}

        {attachment && (
          <div className="chat-preview">
            <img src={attachment} alt="GIF to send" />
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label="Remove GIF"
            >
              ×
            </button>
          </div>
        )}
        {notice && <p className="chat-notice">{notice}</p>}

        <div className="chat-row">
          <textarea
            placeholder={
              paused ? "Chat is paused while a song plays" : "Write a message"
            }
            value={text}
            maxLength={MAX_CHAT_LENGTH}
            disabled={paused}
            onChange={(e) => setText(e.target.value)}
            onPaste={onPaste}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            aria-label="Chat message"
          />
          <button
            type="button"
            onClick={() => setPicking((p) => !p)}
            disabled={paused}
            aria-label="Add GIF"
          >
            GIF
          </button>
          <button
            type="button"
            onClick={send}
            disabled={paused || (!text.trim() && !attachment)}
            aria-label="Send"
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}
