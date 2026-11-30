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

module.exports = { releaseYear };
