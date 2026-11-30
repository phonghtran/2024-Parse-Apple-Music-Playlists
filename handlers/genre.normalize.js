// Normalizes genre tags from the Apple Music export at import time.
// Raw tags in the Music library are untouched; only what goes into the DB changes.
//
// - Spelling/punctuation variants map to one canonical label (ALIASES).
// - Tags that aren't genres (stray numbers, song titles, URLs, contact info)
//   become "" (JUNK, plus anything that looks like a URL or email).
// - Anything not listed is kept as-is, just trimmed.
//
// Keys are lowercase with whitespace collapsed. Add new variants here as they show up.

const ALIASES = {
  // Hip-Hop/Rap (Apple's parent genre)
  "hip-hop/rap": "Hip-Hop/Rap",
  "hip hop/rap": "Hip-Hop/Rap",
  "[hip-hop/rap]": "Hip-Hop/Rap",
  "hip-hop": "Hip-Hop/Rap",
  "hip hop": "Hip-Hop/Rap",
  "rap": "Hip-Hop/Rap",
  "rap/hip hop": "Hip-Hop/Rap",
  "rap/hip-hop": "Hip-Hop/Rap",
  "rap / hip hop": "Hip-Hop/Rap",
  "rap & hip-hop": "Hip-Hop/Rap",
  "hip hop; rap": "Hip-Hop/Rap",

  // R&B/Soul
  "r&b/soul": "R&B/Soul",
  "r&b": "R&B/Soul",
  "rnb/soul": "R&B/Soul",
  "r&b; soul": "R&B/Soul",
  "soul and r&b": "R&B/Soul",

  // Rock / Alternative
  "alt rock": "Alt Rock",
  "alt rocl": "Alt Rock",
  "alt ropck": "Alt Rock",
  "alt. rock": "Alt Rock",
  "alternrock alt. rock": "Alt Rock",
  "alternative rock": "Alt Rock",
  "alternativa": "Alternative",
  "alternativo": "Alternative",
  "indie-rock": "Indie Rock",
  "folk-rock": "Folk Rock",

  // Pop
  "[pop": "Pop",
  "k-pop": "K-Pop",
  "k- pop": "K-Pop",
  "kpop": "K-Pop",
  "j-pop": "J-Pop",
  "indie-pop": "Indie Pop",

  // Misc spelling variants
  "blue": "Blues",
  "blues": "Blues",
  "electonic": "Electronic",
  "singer/songwriter": "Singer/Songwriter",
  "singer-songwriter": "Singer/Songwriter",
  "singer songwriter": "Singer/Songwriter",
  "soundtracks": "Soundtrack",
  "two step garage": "Two-Step Garage",
  "[other]": "Other",
};

const JUNK = new Set([
  "undefined",
  "unknown",
  "µ",
  "#squarian",
  "131",
  "135",
  "148",
  "alexander spit",
  "awesome",
  "boing boing",
  "first ear",
  "five is four letter word",
  "forsure",
  "ice hing",
  "lately",
  "let love",
  "lost prophets",
  "npr music's the austin 100 (2017)",
  "odd future",
  "ordinary day",
  "shinobi vs. dragon ninja",
  "stitch 'em up",
  "sxsw2012 z",
  "we're forgiven",
  "you get me",
]);

const LOOKS_LIKE_JUNK = /@|www\.|\.com\b|\.blogspot\./i;

const normalizeGenre = (raw) => {
  if (raw === undefined || raw === null) return "";

  const trimmed = String(raw).replace(/\s+/g, " ").trim();
  if (trimmed === "") return "";

  const key = trimmed.toLowerCase();
  if (JUNK.has(key) || LOOKS_LIKE_JUNK.test(trimmed)) return "";

  return ALIASES[key] || trimmed;
};

module.exports = { normalizeGenre };
