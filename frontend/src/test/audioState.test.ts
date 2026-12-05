import { DEFAULTS } from "../monitoring/config";
import { AudioStateMachine, type AudioSample } from "../monitoring/audioState";

const run = (m: AudioStateMachine, from: number, to: number, mk: (t: number) => AudioSample) =>
  Array.from({ length: Math.floor((to - from) / DEFAULTS.audioSampleMs) + 1 }, (_, i) => m.push(mk(from + i * DEFAULTS.audioSampleMs))).flat();

const speech = (t: number): AudioSample => ({ t, level: 0.06, speechRatio: 0.8 });
const quiet = (t: number): AudioSample => ({ t, level: 0.002, speechRatio: 0.3 });

test("silence and room noise never produce events", () => {
  expect(run(new AudioStateMachine(), 0, 60000, quiet)).toEqual([]);
});

test("a short cough or word does not fire (needs sustained activity)", () => {
  const m = new AudioStateMachine();
  expect(run(m, 0, 1500, speech)).toEqual([]);
  expect(run(m, 1750, 20000, quiet)).toEqual([]);
});

test("sustained speech-like audio fires once with speech_like metadata", () => {
  const ev = run(new AudioStateMachine(), 0, 6000, speech);
  expect(ev).toHaveLength(1);
  expect(ev[0].metadata.speech_like).toBe(true);
  expect(ev[0].metadata.ongoing).toBe(false);
  expect(ev[0].confidence).toBeLessThanOrEqual(0.6);
});

test("brief pauses inside speech do not reset the activity", () => {
  const m = new AudioStateMachine();
  const mk = (t: number) => (t % 2000 === 750 ? quiet(t) : speech(t));
  expect(run(m, 0, 6000, mk).length).toBe(1);
});

test("very loud non-speech sound is reported separately with lower confidence", () => {
  const ev = run(new AudioStateMachine(), 0, 5000, (t) => ({ t, level: 0.5, speechRatio: 0.2 }));
  expect(ev).toHaveLength(1);
  expect(ev[0].metadata.speech_like).toBe(false);
  expect(ev[0].confidence).toBeLessThan(0.5);
});

test("metadata carries only numbers/flags, never audio", () => {
  const ev = run(new AudioStateMachine(), 0, 6000, speech)[0];
  expect(Object.keys(ev.metadata).sort()).toEqual(["avg_level", "duration_ms", "ongoing", "speech_like"]);
});
