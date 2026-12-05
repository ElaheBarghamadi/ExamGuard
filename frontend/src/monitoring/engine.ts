import { api } from "../services/api";
import { attachBrowserMonitors } from "./browser";
import { AudioMonitor } from "./audio";
import { CameraMonitor } from "./camera";
import { DEFAULTS } from "./config";
import { EventTransport } from "./transport";
import type { Ack, CameraStatus, Emit, MonitorStatus, MonitoringMode, WireEvent } from "./types";

const marker = (attemptId: string) => `eg_mon_${attemptId}`;
export const clearSessionMarker = (attemptId: string) => sessionStorage.removeItem(marker(attemptId));

export interface EngineOptions {
  attemptId: string;
  mode: MonitoringMode;
  audio?: boolean;
  onStatus: (s: MonitorStatus) => void;
  onClosed?: () => void;
}

/** Orchestrates monitors and transport. Everything it emits is a signal for the server to judge, not a verdict. */
export class MonitoringEngine {
  private status: MonitorStatus = { camera: "off", connection: "connecting", fullscreen: !!document.fullscreenElement, detector: "off", microphone: "off" };
  private seq = 0;
  private transport: EventTransport;
  private camera: CameraMonitor | null = null;
  private mic: AudioMonitor | null = null;
  private cleanup: (() => void)[] = [];
  private stopped = false;

  constructor(private o: EngineOptions) {
    const id = o.attemptId;
    this.transport = new EventTransport({
      getTicket: async () => (await api.post<{ ticket: string }>(`/attempts/${id}/ws-ticket/`)).ticket,
      postBatch: (events: WireEvent[]) => api.post<Ack>(`/attempts/${id}/events/`, { events }),
      wsUrl: (t) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/attempts/${id}/events/?ticket=${encodeURIComponent(t)}`,
      getStatus: () => ({ camera: this.status.camera, microphone: this.status.microphone }),
      onConnection: (c) => this.set({ connection: c }),
      onClosed: o.onClosed,
      heartbeatMs: DEFAULTS.heartbeatMs,
    });
  }

  private set(p: Partial<MonitorStatus>) {
    this.status = { ...this.status, ...p };
    if (!this.stopped) this.o.onStatus(this.status);
  }

  readonly emit: Emit = (type, confidence, metadata = {}) => {
    this.transport.send({
      client_event_id: crypto.randomUUID(), event_type: type, confidence,
      client_timestamp: new Date().toISOString(), sequence: this.seq++, metadata,
    });
  };

  async start() {
    this.transport.start();
    this.emit("MONITORING_STARTED", 1, { mode: this.o.mode });
    if (sessionStorage.getItem(marker(this.o.attemptId))) this.emit("PAGE_RELOADED", 1, { resumed: true });
    sessionStorage.setItem(marker(this.o.attemptId), "1");

    this.cleanup.push(attachBrowserMonitors(this.emit));
    const onFs = () => this.set({ fullscreen: !!document.fullscreenElement });
    document.addEventListener("fullscreenchange", onFs);
    this.cleanup.push(() => document.removeEventListener("fullscreenchange", onFs));

    if (this.o.mode === "camera") {
      this.camera = new CameraMonitor({
        emit: this.emit,
        onCamera: (camera: CameraStatus) => this.set({ camera }),
        onDetector: (detector) => this.set({ detector }),
      });
      await this.camera.start();
    }
    if (this.o.audio) {
      this.mic = new AudioMonitor({ emit: this.emit, onMic: (microphone) => this.set({ microphone }) });
      await this.mic.start();
    }
  }

  stop() {
    this.stopped = true;
    this.cleanup.forEach((f) => f());
    this.camera?.stop();
    this.mic?.stop();
    void this.transport.stop();
  }
}
