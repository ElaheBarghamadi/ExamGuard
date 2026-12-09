import { AudioStateMachine } from "./audioState";
import { DEFAULTS } from "./config";
import type { Emit, MicStatus } from "./types";

export interface AudioCallbacks {
  emit: Emit;
  onMic: (s: MicStatus) => void;
}

/** On-device audio level analysis. Audio is never recorded, stored or uploaded: only event metadata leaves the device. */
export class AudioMonitor {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private timer = 0;
  private machine = new AudioStateMachine();

  constructor(private cb: AudioCallbacks) {}

  async start(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false }, video: false });
    } catch (e) {
      this.cb.onMic("unavailable");
      this.cb.emit("MICROPHONE_DISCONNECTED", 1, { reason: e instanceof DOMException ? e.name : "unknown", at: "start" });
      return;
    }
    const track = this.stream.getAudioTracks()[0];
    track.onended = () => { this.cb.onMic("unavailable"); this.cb.emit("MICROPHONE_DISCONNECTED", 1, { reason: "track_ended" }); };
    track.onmute = () => { this.cb.onMic("unavailable"); this.cb.emit("MICROPHONE_DISCONNECTED", 1, { reason: "track_muted" }); };
    track.onunmute = () => this.cb.onMic("ok");

    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(analyser); // analysis only: never connected to the speakers
    this.cb.onMic("ok");

    const time = new Float32Array(analyser.fftSize);
    const freq = new Float32Array(analyser.frequencyBinCount);
    const binHz = this.ctx.sampleRate / analyser.fftSize;
    this.timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(time);
      analyser.getFloatFrequencyData(freq);
      const level = Math.sqrt(time.reduce((a, v) => a + v * v, 0) / time.length);
      let band = 0, total = 0;
      freq.forEach((db, i) => {
        const p = Math.pow(10, db / 10);
        total += p;
        const hz = i * binHz;
        if (hz >= 300 && hz <= 3400) band += p;
      });
      for (const e of this.machine.push({ t: Date.now(), level, speechRatio: total > 0 ? band / total : 0 })) this.cb.emit(e.type, e.confidence, e.metadata);
    }, DEFAULTS.audioSampleMs);
  }

  stop() {
    window.clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.onmute = null; t.stop(); });
    void this.ctx?.close();
    this.stream = null;
    this.ctx = null;
  }
}
