import type { FaceDetector } from "@mediapipe/tasks-vision";

import { DEFAULTS, type MonitorConfig } from "./config";
import { FaceStateMachine, frameStats } from "./faceState";
import type { CameraStatus, DetectorStatus, Emit } from "./types";

export interface CameraCallbacks {
  emit: Emit;
  onCamera: (s: CameraStatus) => void;
  onDetector: (s: DetectorStatus) => void;
}

/**
 * On-device camera monitoring. Frames are analysed locally (face count, brightness); no video or image is ever
 * uploaded or stored. This is face DETECTION only: there is no identity recognition.
 */
export class CameraMonitor {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private timer = 0;
  private detector: FaceDetector | null = null;
  private machine: FaceStateMachine;
  private canvas = document.createElement("canvas");
  private permission: PermissionStatus | null = null;

  constructor(private cb: CameraCallbacks, cfg: MonitorConfig = DEFAULTS, private intervalMs = cfg.sampleIntervalMs) {
    this.machine = new FaceStateMachine(cfg);
    this.canvas.width = 32;
    this.canvas.height = 24;
  }

  async start(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" }, audio: false });
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      this.cb.onCamera(denied ? "denied" : "unavailable");
      this.cb.emit(denied ? "CAMERA_PERMISSION_LOST" : "CAMERA_INTERRUPTED", 1, { reason: e instanceof DOMException ? e.name : "unknown", at: "start" });
      return;
    }
    const track = this.stream.getVideoTracks()[0];
    track.onended = () => { this.cb.onCamera("interrupted"); this.cb.emit("CAMERA_INTERRUPTED", 1, { reason: "track_ended" }); };
    track.onmute = () => { this.cb.onCamera("interrupted"); this.cb.emit("CAMERA_INTERRUPTED", 1, { reason: "track_muted" }); };
    track.onunmute = () => this.cb.onCamera("ok");
    void this.watchPermission();

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = this.stream;
    await video.play().catch(() => undefined);
    this.video = video;
    this.cb.onCamera("ok");

    await this.loadDetector();
    this.timer = window.setInterval(() => this.sample(), this.intervalMs);
  }

  private async watchPermission() {
    try {
      this.permission = await navigator.permissions.query({ name: "camera" as PermissionName });
      this.permission.onchange = () => {
        if (this.permission?.state === "denied") {
          this.cb.onCamera("denied");
          this.cb.emit("CAMERA_PERMISSION_LOST", 1, { reason: "permission_revoked" });
        }
      };
    } catch {
      /* Permissions API for camera is not available in every browser (e.g. Firefox) */
    }
  }

  private async loadDetector() {
    try {
      const { FaceDetector: FD, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      this.detector = await FD.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/models/blaze_face_short_range.tflite" },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.5,
      });
      this.cb.onDetector("active");
    } catch (e) {
      this.detector = null;
      this.cb.onDetector("unavailable");
      this.cb.emit("MONITORING_DEGRADED", 1, { reason: "face_detector_unavailable", detail: String(e).slice(0, 120) });
    }
  }

  private sample() {
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, this.canvas.width, this.canvas.height);
    const { luminance, contrast } = frameStats(ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data);

    let faces: { x: number; y: number; w: number; h: number }[] = [];
    if (this.detector) {
      try {
        const r = this.detector.detectForVideo(v, performance.now());
        faces = r.detections.flatMap((d) => (d.boundingBox ? [{
          x: d.boundingBox.originX / v.videoWidth, y: d.boundingBox.originY / v.videoHeight,
          w: d.boundingBox.width / v.videoWidth, h: d.boundingBox.height / v.videoHeight,
        }] : []));
      } catch { /* a failed frame is ignored; temporal smoothing absorbs it */ }
    }
    for (const e of this.machine.push({ t: Date.now(), faces, facesKnown: this.detector !== null, luminance, contrast })) {
      this.cb.emit(e.type, e.confidence, e.metadata);
    }
  }

  stop() {
    window.clearInterval(this.timer);
    if (this.permission) this.permission.onchange = null;
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.onmute = null; t.stop(); });
    this.detector?.close();
    this.stream = null;
    this.video = null;
    this.detector = null;
  }
}
