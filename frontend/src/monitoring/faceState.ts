import { DEFAULTS, type MonitorConfig } from "./config";

export interface Box { x: number; y: number; w: number; h: number } // normalized 0..1
export interface FaceSample {
  t: number; // ms
  faces: Box[];
  facesKnown: boolean; // false when the detector is unavailable: only occlusion is evaluated
  luminance: number;
  contrast: number;
}
export type FaceEventType = "FACE_NOT_DETECTED" | "MULTIPLE_FACES_DETECTED" | "FACE_OUT_OF_FRAME" | "CAMERA_OCCLUDED";
export interface FaceEvent {
  type: FaceEventType;
  confidence: number;
  metadata: Record<string, number | boolean>;
}

/** Mean luminance and contrast of RGBA pixel data; used for occlusion indicators. */
export function frameStats(rgba: ArrayLike<number>): { luminance: number; contrast: number } {
  const n = Math.floor(rgba.length / 4);
  if (n === 0) return { luminance: 0, contrast: 0 };
  let sum = 0, sumSq = 0;
  for (let i = 0; i < n; i++) {
    const y = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    sum += y;
    sumSq += y * y;
  }
  const mean = sum / n;
  return { luminance: mean, contrast: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) };
}

/** Tracks one condition over time with tolerance for brief dropouts; fires once at threshold, then periodically. */
export class Latch {
  private since: number | null = null;
  private last = 0;
  private lastFired: number | null = null;
  constructor(private thresholdMs: number, private toleranceMs: number, private repeatMs: number) {}

  update(active: boolean, t: number): { duration: number; ongoing: boolean } | null {
    if (active) {
      if (this.since === null) this.since = t;
      this.last = t;
    } else if (this.since !== null && t - this.last > this.toleranceMs) {
      this.since = null;
      this.lastFired = null;
    }
    if (this.since === null || !active) return null;
    const duration = this.last - this.since;
    if (duration < this.thresholdMs) return null;
    if (this.lastFired === null) {
      this.lastFired = t;
      return { duration, ongoing: false };
    }
    if (t - this.lastFired >= this.repeatMs) {
      this.lastFired = t;
      return { duration, ongoing: true };
    }
    return null;
  }
}

const confidence = (duration: number, threshold: number) =>
  Math.round((0.6 + 0.35 * Math.min(1, duration / (2 * threshold))) * 100) / 100;

export class FaceStateMachine {
  private occluded: Latch;
  private none: Latch;
  private multi: Latch;
  private edge: Latch;

  constructor(private cfg: MonitorConfig = DEFAULTS) {
    const mk = (ms: number) => new Latch(ms, cfg.toleranceMs, cfg.repeatMs);
    this.occluded = mk(cfg.occludedMs);
    this.none = mk(cfg.noFaceMs);
    this.multi = mk(cfg.multiFaceMs);
    this.edge = mk(cfg.outOfFrameMs);
  }

  private isOutOfFrame(b: Box): boolean {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, m = this.cfg.edgeMargin;
    return b.x < 0.01 || b.y < 0.01 || b.x + b.w > 0.99 || b.y + b.h > 0.99 || cx < m || cx > 1 - m || cy < m || cy > 1 - m;
  }

  /** Feed one sample; returns zero or more events. Occlusion explains a missing face, so it is not double counted. */
  push(s: FaceSample): FaceEvent[] {
    const out: FaceEvent[] = [];
    const c = this.cfg;
    const occluded = s.luminance < c.minLuminance || s.contrast < c.minContrast;
    const n = s.faces.length;

    const o = this.occluded.update(occluded, s.t);
    if (o) out.push({ type: "CAMERA_OCCLUDED", confidence: confidence(o.duration, c.occludedMs),
      metadata: { duration_ms: o.duration, ongoing: o.ongoing, luminance: Math.round(s.luminance), contrast: Math.round(s.contrast) } });

    const known = s.facesKnown && !occluded;
    const none = this.none.update(known && n === 0, s.t);
    if (none) out.push({ type: "FACE_NOT_DETECTED", confidence: confidence(none.duration, c.noFaceMs),
      metadata: { duration_ms: none.duration, ongoing: none.ongoing } });

    const multi = this.multi.update(known && n >= 2, s.t);
    if (multi) out.push({ type: "MULTIPLE_FACES_DETECTED", confidence: confidence(multi.duration, c.multiFaceMs),
      metadata: { duration_ms: multi.duration, ongoing: multi.ongoing, face_count: n } });

    const edge = this.edge.update(known && n === 1 && this.isOutOfFrame(s.faces[0]), s.t);
    if (edge) out.push({ type: "FACE_OUT_OF_FRAME", confidence: confidence(edge.duration, c.outOfFrameMs),
      metadata: { duration_ms: edge.duration, ongoing: edge.ongoing } });
    return out;
  }
}
