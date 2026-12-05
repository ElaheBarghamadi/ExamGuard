import { EventTransport, type WebSocketLike } from "../monitoring/transport";
import type { Ack, WireEvent } from "../monitoring/types";

class FakeWS implements WebSocketLike {
  static instances: FakeWS[] = [];
  readyState = 0;
  sent: { type: string; events?: WireEvent[] }[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  closedWith?: number;
  constructor(public url: string) { FakeWS.instances.push(this); }
  send(d: string) { this.sent.push(JSON.parse(d)); }
  close(code?: number) { this.closedWith = code; this.readyState = 3; this.onclose?.({}); }
  open() { this.readyState = 1; this.onopen?.({}); }
  serverAck(ack: Partial<Ack>) { this.onmessage?.({ data: JSON.stringify({ type: "ack", accepted: [], duplicates: [], rejected: [], ...ack }) }); }
}

const ev = (id: string): WireEvent => ({ client_event_id: id, event_type: "WINDOW_FOCUS_LOST", confidence: 1, client_timestamp: new Date().toISOString(), sequence: 0, metadata: {} });
const tick = () => new Promise((r) => setTimeout(r, 0));

function make(extra: Partial<ConstructorParameters<typeof EventTransport>[0]> = {}) {
  FakeWS.instances = [];
  return new EventTransport({
    getTicket: async () => "t1", postBatch: async () => ({ accepted: [], duplicates: [], rejected: [] }),
    wsUrl: (t) => `ws://x/?ticket=${t}`, wsFactory: (u) => new FakeWS(u), heartbeatMs: 1e9, restFlushMs: 1e9, ...extra,
  });
}

test("events queued before the socket opens are sent on open and removed only when acked", async () => {
  const t = make();
  t.start();
  t.send(ev("a"));
  await tick();
  const ws = FakeWS.instances[0];
  expect(ws.sent).toHaveLength(0);
  ws.open();
  expect(ws.sent[0].events?.map((e) => e.client_event_id)).toEqual(["a"]);
  expect(t.pending).toBe(1);
  ws.serverAck({ accepted: ["a"] });
  expect(t.pending).toBe(0);
  await t.stop();
  expect(ws.closedWith).toBe(4000);
});

test("unacked events are resent after a reconnect (server dedupes)", async () => {
  vi.useFakeTimers();
  const t = make();
  t.start();
  await vi.advanceTimersByTimeAsync(0);
  const first = FakeWS.instances[0];
  first.open();
  t.send(ev("b"));
  first.close(); // connection drops before ack
  await vi.advanceTimersByTimeAsync(2000);
  const second = FakeWS.instances[1];
  second.open();
  expect(second.sent[0].events?.map((e) => e.client_event_id)).toEqual(["b"]);
  vi.useRealTimers();
});

test("REST fallback delivers events while the socket is down", async () => {
  vi.useFakeTimers();
  const posted: string[][] = [];
  const t = make({
    getTicket: async () => { throw new Error("offline"); }, restFlushMs: 1000,
    postBatch: async (events) => { posted.push(events.map((e) => e.client_event_id)); return { accepted: events.map((e) => e.client_event_id), duplicates: [], rejected: [] }; },
  });
  t.start();
  t.send(ev("c"));
  await vi.advanceTimersByTimeAsync(1500);
  expect(posted).toEqual([["c"]]);
  expect(t.pending).toBe(0);
  vi.useRealTimers();
});

test("server 'closed' message stops reconnecting", async () => {
  let closed = false;
  const t = make({ onClosed: () => { closed = true; } });
  t.start();
  await tick();
  const ws = FakeWS.instances[0];
  ws.open();
  ws.onmessage?.({ data: JSON.stringify({ type: "closed" }) });
  ws.close(4410);
  expect(closed).toBe(true);
  expect(FakeWS.instances).toHaveLength(1);
});
