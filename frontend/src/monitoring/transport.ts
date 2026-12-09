import type { Ack, WireEvent } from "./types";

export interface WebSocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface TransportDeps {
  getTicket: () => Promise<string>;
  postBatch: (events: WireEvent[]) => Promise<Ack>; // REST fallback
  wsUrl: (ticket: string) => string;
  wsFactory?: (url: string) => WebSocketLike;
  getStatus?: () => { camera: string; microphone: string };
  onConnection?: (s: "connected" | "reconnecting" | "closed") => void;
  onClosed?: () => void;
  heartbeatMs?: number;
  restFlushMs?: number;
}

const OPEN = 1;
const BATCH = 50;
export const CLIENT_CLOSE = 4000;

/**
 * Reliable at-least-once event delivery: events are queued until the server acks them (the server dedupes by
 * client_event_id, so resending is safe). Uses a WebSocket with exponential-backoff reconnect and falls back to REST.
 */
export class EventTransport {
  private queue = new Map<string, WireEvent>();
  private inflight = new Set<string>();
  private ws: WebSocketLike | null = null;
  private stopped = false;
  private failures = 0;
  private restBusy = false;
  private timers: number[] = [];
  private reconnectTimer = 0;

  constructor(private d: TransportDeps) {}

  get pending(): number { return this.queue.size; }

  start() {
    void this.connect();
    this.timers.push(window.setInterval(() => this.heartbeat(), this.d.heartbeatMs ?? 10000));
    this.timers.push(window.setInterval(() => void this.restFlush(), this.d.restFlushMs ?? 5000));
  }

  send(e: WireEvent) {
    this.queue.set(e.client_event_id, e);
    this.flush();
  }

  async stop() {
    this.stopped = true;
    this.timers.forEach((t) => window.clearInterval(t));
    window.clearTimeout(this.reconnectTimer);
    if (this.queue.size > 0 && !(this.ws && this.ws.readyState === OPEN)) await this.restFlush(true);
    this.flush();
    this.ws?.close(CLIENT_CLOSE);
    this.ws = null;
  }

  private open(): boolean { return !!this.ws && this.ws.readyState === OPEN; }

  private flush() {
    if (!this.open()) return;
    const batch = [...this.queue.values()].filter((e) => !this.inflight.has(e.client_event_id)).slice(0, BATCH);
    if (batch.length === 0) return;
    batch.forEach((e) => this.inflight.add(e.client_event_id));
    this.ws!.send(JSON.stringify({ type: "events", events: batch }));
  }

  private settle(ack: Ack) {
    [...ack.accepted, ...ack.duplicates, ...ack.rejected.map((r) => r.id).filter((x): x is string => !!x)].forEach((id) => {
      this.queue.delete(id);
      this.inflight.delete(id);
    });
  }

  private heartbeat() {
    if (!this.open()) return;
    const s = this.d.getStatus?.() ?? { camera: "off", microphone: "off" };
    this.ws!.send(JSON.stringify({ type: "heartbeat", ...s }));
  }

  private async restFlush(force = false) {
    if ((this.open() && !force) || this.restBusy || this.queue.size === 0) return;
    this.restBusy = true;
    try {
      this.settle(await this.d.postBatch([...this.queue.values()].slice(0, BATCH)));
    } catch {
      /* stays queued; retried on the next tick or reconnect */
    } finally {
      this.restBusy = false;
    }
  }

  private async connect() {
    if (this.stopped) return;
    try {
      const ticket = await this.d.getTicket();
      if (this.stopped) return;
      const ws = this.d.wsFactory ? this.d.wsFactory(this.d.wsUrl(ticket)) : (new WebSocket(this.d.wsUrl(ticket)) as unknown as WebSocketLike);
      this.ws = ws;
      ws.onopen = () => {
        this.failures = 0;
        this.inflight.clear();
        this.d.onConnection?.("connected");
        this.flush();
        this.heartbeat();
      };
      ws.onmessage = (m) => {
        let msg: { type?: string } & Partial<Ack>;
        try { msg = JSON.parse(m.data); } catch { return; }
        if (msg.type === "ack") {
          this.settle({ accepted: msg.accepted ?? [], duplicates: msg.duplicates ?? [], rejected: msg.rejected ?? [] });
          this.flush();
        } else if (msg.type === "closed") {
          this.stopped = true;
          this.d.onConnection?.("closed");
          this.d.onClosed?.();
        }
      };
      ws.onclose = () => {
        this.inflight.clear();
        this.ws = null;
        if (!this.stopped) this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    this.d.onConnection?.("reconnecting");
    const delay = Math.min(30000, 1000 * 2 ** this.failures) * (0.5 + Math.random() / 2);
    this.failures += 1;
    this.reconnectTimer = window.setTimeout(() => void this.connect(), delay);
  }
}
