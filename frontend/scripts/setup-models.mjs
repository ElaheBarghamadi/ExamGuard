// Copies the MediaPipe WASM runtime and downloads the face-detector model so they are served from our own origin
// (no third-party requests at exam time). Never fails the install: without them, face detection degrades gracefully.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";

const wasmSrc = "node_modules/@mediapipe/tasks-vision/wasm";
if (existsSync(wasmSrc)) {
  mkdirSync("public/mediapipe", { recursive: true });
  cpSync(wasmSrc, "public/mediapipe/wasm", { recursive: true });
  console.log("[setup-models] copied MediaPipe wasm -> public/mediapipe/wasm");
} else {
  console.warn("[setup-models] @mediapipe/tasks-vision not installed yet; skipped wasm copy");
}

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
const dest = "public/models/blaze_face_short_range.tflite";
if (!existsSync(dest)) {
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mkdirSync("public/models", { recursive: true });
    writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    console.log("[setup-models] downloaded face detector model");
  } catch (e) {
    console.warn(`[setup-models] could not download the model (${e}). Download it manually to ${dest}; until then face detection runs in degraded mode.`);
  }
}
