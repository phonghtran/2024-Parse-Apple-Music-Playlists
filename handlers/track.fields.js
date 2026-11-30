// Field extraction for tracks from the Apple Music XML export.

const PLACEHOLDER_FROM = new Date("1969-11-01T00:00:00Z");
const PLACEHOLDER_TO = new Date("1970-01-01T00:00:00Z");

// Release year: the Year tag, falling back to Release Date. null when neither is usable.
const releaseYear = (track) => {
  if (Number.isInteger(track.Year) && track.Year > 1900) return track.Year;

  if (track["Release Date"]) {
    const d = new Date(track["Release Date"]);
    // Apple Music writes 1969-12-23T14:12:16Z when the real date is unknown:
    // skip anything in the weeks just before the Unix epoch.
    const placeholder = d >= PLACEHOLDER_FROM && d < PLACEHOLDER_TO;
    const y = d.getUTCFullYear();
    if (!placeholder && y > 1900) return y;
  }

  return null;
};

// Cache of release years looked up online (scripts/lookup-release-years.js).
// Rows with year NULL are songs looked up without a confident match.
// Survives a Drop Table rebuild, which only drops tracks and keyedSongs.
const RELEASE_YEARS_SCHEMA = `CREATE TABLE IF NOT EXISTS releaseYears (
  pairedName TEXT PRIMARY KEY,
  year INTEGER,
  source TEXT,
  mbid TEXT,
  score INTEGER,
  matchedTitle TEXT,
  matchedArtist TEXT,
  lookedUpAt TEXT
)`;

module.exports = { releaseYear, RELEASE_YEARS_SCHEMA };
