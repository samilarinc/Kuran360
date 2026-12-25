// Longer steps are seeks or gaps in the reports, not listening
const MAX_STEP_MS = 5000;
const FLUSH_SECONDS = 10;

/** Adds up the listening time of a long recording from its position reports, per surah */
export const createListenMeter = (log: (surah: number, seconds: number) => void) => {
  let surah = 0;
  let seconds = 0;
  let lastMs: number | null = null;
  let wasPlaying = false;
  const flush = () => {
    if (seconds > 0) log(surah, seconds);
    seconds = 0;
  };
  const tick = (currentSurah: number, positionMs: number, playing: boolean) => {
    if (currentSurah !== surah) flush();
    surah = currentSurah;
    const step = lastMs === null ? 0 : positionMs - lastMs;
    if (wasPlaying && step > 0 && step <= MAX_STEP_MS) seconds += step / 1000;
    lastMs = positionMs;
    wasPlaying = playing;
    if (seconds >= FLUSH_SECONDS) flush();
  };
  return { tick, flush };
};
