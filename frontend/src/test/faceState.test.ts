import { DEFAULTS } from "../monitoring/config";
import { FaceStateMachine, frameStats, type FaceSample } from "../monitoring/faceState";

const centered = { x: 0.35, y: 0.25, w: 0.3, h: 0.4 };
const sample = (t: number, faces = [centered], extra: Partial<FaceSample> = {}): FaceSample =>
  ({ t, faces, facesKnown: true, luminance: 120, contrast: 40, ...extra });

function run(m: FaceStateMachine, from: number, to: number, mk: (t: number) => FaceSample) {
  return Array.from({ length: Math.floor((to - from) / DEFAULTS.sampleIntervalMs) + 1 }, (_, i) => m.push(mk(from + i * DEFAULTS.sampleIntervalMs))).flat();
}

test("a normally present face never produces events", () => {
  expect(run(new FaceStateMachine(), 0, 60000, (t) => sample(t))).toEqual([]);
});

test("a brief detection failure is smoothed away (no false positive)", () => {
  const m = new FaceStateMachine();
  expect(run(m, 0, 2000, (t) => sample(t, []))).toEqual([]);
  expect(run(m, 2500, 20000, (t) => sample(t))).toEqual([]);
});

test("a face missing for the threshold fires once, then repeats only after repeatMs", () => {
  const m = new FaceStateMachine();
  const ev = run(m, 0, 20000, (t) => sample(t, []));
  expect(ev.filter((e) => e.type === "FACE_NOT_DETECTED")).toHaveLength(1);
  expect(ev[0].metadata.ongoing).toBe(false);
  const longer = run(new FaceStateMachine(), 0, 40000, (t) => sample(t, []));
  expect(longer.filter((e) => e.type === "FACE_NOT_DETECTED")).toHaveLength(2);
});

test("multiple faces fire after the threshold with face_count", () => {
  const ev = run(new FaceStateMachine(), 0, 4000, (t) => sample(t, [centered, { ...centered, x: 0.05 }]));
  expect(ev.map((e) => e.type)).toEqual(["MULTIPLE_FACES_DETECTED"]);
  expect(ev[0].metadata.face_count).toBe(2);
});

test("face at the frame edge is reported as out of frame", () => {
  const ev = run(new FaceStateMachine(), 0, 4000, (t) => sample(t, [{ x: 0.82, y: 0.3, w: 0.18, h: 0.3 }]));
  expect(ev.map((e) => e.type)).toEqual(["FACE_OUT_OF_FRAME"]);
});

test("a covered lens reports occlusion and does NOT also report a missing face", () => {
  const ev = run(new FaceStateMachine(), 0, 10000, (t) => sample(t, [], { luminance: 3, contrast: 1 }));
  expect(ev.map((e) => e.type)).toEqual(["CAMERA_OCCLUDED"]);
});

test("without a working detector only occlusion is evaluated", () => {
  const m = new FaceStateMachine();
  expect(run(m, 0, 30000, (t) => sample(t, [], { facesKnown: false }))).toEqual([]);
});

test("confidence stays within bounds and frameStats works on flat/black frames", () => {
  const ev = run(new FaceStateMachine(), 0, 60000, (t) => sample(t, []));
  ev.forEach((e) => { expect(e.confidence).toBeGreaterThan(0.5); expect(e.confidence).toBeLessThanOrEqual(0.95); });
  expect(frameStats(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]))).toEqual({ luminance: 0, contrast: 0 });
  expect(frameStats([])).toEqual({ luminance: 0, contrast: 0 });
});
