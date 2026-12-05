/** Heuristic thresholds. Detection signals are probabilistic; these defaults favour fewer false positives. */
export const DEFAULTS = {
  sampleIntervalMs: 500,
  noFaceMs: 5000,
  multiFaceMs: 3000,
  outOfFrameMs: 3000,
  occludedMs: 3000,
  toleranceMs: 1000, // brief detector dropouts do not reset a running condition
  repeatMs: 30000, // while a condition persists, re-report at most this often
  minLuminance: 15, // mean luma (0-255) below this looks like a covered lens
  minContrast: 5, // luma std-dev below this looks like a blank frame
  edgeMargin: 0.08,
  heartbeatMs: 10000,
  // audio (on-device): speech-like = enough energy with most of it in the 300-3400 Hz voice band
  audioSampleMs: 250,
  audioSpeechLevel: 0.02,
  audioSpeechRatio: 0.55,
  audioLoudLevel: 0.25,
  audioActivityMs: 3000,
};
export type MonitorConfig = typeof DEFAULTS;
