// words that never get picked from a song title
const SKIP = new Set(
  (
    "the a an of and or to in on at for by with from is are it its i me my you your we " +
    "he she they this that official video audio music lyrics lyric remastered remaster " +
    "remix live version hd hq 4k mv visualizer le la les de du des un une et el los y"
  ).split(" "),
);

// "slot a" takes the first word of a song, "slot n" takes the last one
const TEMPLATES = [
  "The {n} Remix",
  "{a} {n}",
  "{n} of the {n}",
  "{n} in my {n}",
  "{a} {n} in the {n}",
  "{a} {n} and the {n}",
  "The {n} of my {a} {n}",
  "{a} {n} in the {a} {n}",
  "{n} of the {a} {n} and {n}",
  "When the {a} {n} Meets my {a} {n}",
];

const slots = (t: string) => t.match(/\{[an]\}/g)!.length;

// same seed = same "random" numbers, so every player sees the same title
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// "Artist - Song (Official Video)" -> ["Song"]
function songWords(title: string): string[] {
  const parts = title
    .replace(/[([{【].*?[)\]}】]/g, " ")
    .replace(/\b(?:feat|ft)\b\.?[^-–—|]*/gi, " ")
    .split(/\s+[-–—]\s+|\s*[|:"“”]\s*/)
    .filter((p) => p.trim());

  return (parts[1] ?? parts[0] ?? "")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w && !SKIP.has(w.toLowerCase()));
}

export function mashupTitle(songs: { title: string }[], seed: number): string {
  const rand = seeded(seed);
  const pool = songs.map((s) => songWords(s.title)).filter((w) => w.length);
  if (!pool.length) return "Mystery Mashup";

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // use the longest phrases the number of songs allows
  const most = Math.max(
    ...TEMPLATES.map(slots).filter((n) => n <= pool.length),
  );
  const choices = TEMPLATES.filter((t) => slots(t) === most);
  const template = choices[Math.floor(rand() * choices.length)];

  let next = 0;
  return template.replace(/\{([an])\}/g, (_m, kind) => {
    const words = pool[next++];
    const word = kind === "a" ? words[0] : words[words.length - 1];
    return word[0].toUpperCase() + word.slice(1).toLowerCase();
  });
}
