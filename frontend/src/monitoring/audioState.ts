import { DEFAULTS, type MonitorConfig } from "./config";
import { Latch } from "./faceState";

export interface AudioSample {
  t: number; // ms
  level: number; // RMS 0..1
  speechRatio: number; // share of spectral energy in the 300-3400 Hz band, 0..1
}
export interface AudioEvent {
  type: "AUDIO_ACTIVITY_DETECTED";
  confidence: number;
  metadata: { duration_ms: number; avg_level: number; speech_like: boolean; ongoing: boolean };
}

/**
 * Detects sustained speech-like or very loud audio from on-device measurements only (levels, never samples).
 * This indicates audio activity, NOT communication or cheating. Overlapping-speech detection is not implemented.
 */
export class AudioStateMachine {
  private speech: Latch;
  private loud: Latch;
  private recent: number[] = [];

  constructor(private cfg: MonitorConfig = DEFAULTS) {
    this.speech = new Latch(cfg.audioActivityMs, cfg.toleranceMs, cfg.repeatMs);
    this.loud = new Latch(cfg.audioActivityMs, cfg.toleranceMs, cfg.repeatMs);
  }

  push(s: AudioSample): AudioEvent[] {
    const c = this.cfg;
    this.recent = [...this.recent.slice(-11), s.level];
    const avg = Math.round((this.recent.reduce((a, b) => a + b, 0) / this.recent.length) * 1000) / 1000;
    const out: AudioEvent[] = [];
    const speechLike = s.level >= c.audioSpeechLevel && s.speechRatio >= c.audioSpeechRatio;
    const sp = this.speech.update(speechLike, s.t);
    if (sp) out.push({ type: "AUDIO_ACTIVITY_DETECTED", confidence: 0.6, metadata: { duration_ms: sp.duration, avg_level: avg, speech_like: true, ongoing: sp.ongoing } });
    const ld = this.loud.update(!speechLike && s.level >= c.audioLoudLevel, s.t);
    if (ld) out.push({ type: "AUDIO_ACTIVITY_DETECTED", confidence: 0.4, metadata: { duration_ms: ld.duration, avg_level: avg, speech_like: false, ongoing: ld.ongoing } });
    return out;
  }
}
