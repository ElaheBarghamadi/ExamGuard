/* ExamGuard proctoring engine.
 *
 * Runs entirely on the examinee's device and reports *signals*, never verdicts:
 *  - camera frames (JPEG snapshots) are uploaded as evidence for a human reviewer
 *  - face presence/count is measured on-device (Shape Detection API when available)
 *  - browser signals (tab switch, focus loss, fullscreen exit) become monitoring events
 *
 * Severity, weights and risk scoring all live on the server. This file must stay a
 * sensor, not a judge.
 */
(() => {
  "use strict";

  const SNAPSHOT_WIDTH = 480;
  const SNAPSHOT_HEIGHT = 360;
  const SNAPSHOT_QUALITY = 0.55;
  const FACE_CHECK_MS = 1200;
  const PRESENCE_POST_MS = 4000;      // heartbeat to the presence gate
  const PRESENCE_FAST_MS = 1500;      // faster reporting while paused, so the resume feels instant
  const MOTION_GRID = 16;             // downsampled luminance grid for the heuristic detector
  const MOTION_SUSTAINED_MS = 2500;   // how long a "something is there" verdict must persist
  const FACE_MISSING_AFTER_MS = 6000;
  const MULTI_FACE_AFTER_MS = 3000;
  const OCCLUDED_BRIGHTNESS = 0.05;
  const EVENT_GAP_MS = { FACE_NOT_DETECTED: 20000, FACE_OUT_OF_FRAME: 45000, MULTIPLE_FACES_DETECTED: 20000, CAMERA_OCCLUDED: 30000, AUDIO_ACTIVITY_DETECTED: 30000 };
  const HEARTBEAT_MS = 12000;
  const FLUSH_MS = 4000;

  const session = {
    active: false,
    attemptId: null,
    ctx: null,
    stream: null,
    video: null,
    canvas: null,
    canvasCtx: null,
    audioCtx: null,
    analyser: null,
    analyserData: null,
    socket: null,
    socketReady: false,
    queue: [],
    sequence: 0,
    lastSentAt: {},
    faceDetector: null,
    faceMissingSince: null,
    multiFaceSince: null,
    lastBrightness: null,
    faceCount: null,
    cameraState: "off",
    micState: "off",
    audioLevel: 0,
    audioAboveSince: null,
    intervalTimer: null,
    faceTimer: null,
    heartbeatTimer: null,
    flushTimer: null,
    reconnectTimer: null,
    reconnectDelay: 1000,
    socketFailures: 0,
    socketDisabled: false,
    snapshotTimer: null,
    lastSnapshotAt: 0,
    eventsSent: 0,
    snapshotsSent: 0,
    mounted: false,
    fullscreenRef: null,
    // presence gate
    presenceTimer: null,
    presence: null,             // { required, paused, reason, strikes, ... } from the server
    facePresent: null,          // latest on-device verdict
    faceSupported: null,        // "shape" | "heuristic" | "none"
    lastPresenceAt: 0,
    motionPrev: null,
    motionScore: 0,
    motionSince: null,
    presenceFailures: 0,
    liveUntil: null,
    liveTimer: null,
    liveBusy: false,
    liveFramesSent: 0,
    cameraRetries: 0,
    cameraRetryTimer: null,
  };

  /* ------------------------------------------------------------------ status */

  function status() {
    return {
      active: session.active,
      camera: session.cameraState,
      microphone: session.micState,
      audioLevel: session.audioLevel,
      faces: session.faceCount,
      brightness: session.lastBrightness,
      socket: session.socketReady ? "online" : session.active ? "offline" : "off",
      transport: session.socketDisabled ? "rest" : "websocket",
      queued: session.queue.length,
      events: session.eventsSent,
      snapshots: session.snapshotsSent,
      lastSnapshotAt: session.lastSnapshotAt,
      fullscreen: Boolean(document.fullscreenElement),
      presence: session.presence,
      facePresent: session.facePresent,
      faceSupported: session.faceSupported,
      paused: Boolean(session.presence?.paused),
      live: Boolean(session.liveUntil && Date.now() < session.liveUntil),
    };
  }

  function publish(extra = {}) {
    const snapshot = { ...status(), ...extra };
    session.ctx?.onStatus?.(snapshot);
    return snapshot;
  }

  /* ------------------------------------------------------------------ events */

  function newId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function emit(eventType, metadata = {}, confidence = 1, { force = false } = {}) {
    if (!session.active && eventType !== "MONITORING_STARTED") return;
    const now = Date.now();
    const gap = EVENT_GAP_MS[eventType] ?? 0;
    const last = session.lastSentAt[eventType] || 0;
    if (!force && gap && now - last < gap) return;
    session.lastSentAt[eventType] = now;
    const event = {
      client_event_id: newId(),
      event_type: eventType,
      confidence: Math.max(0, Math.min(1, Number(confidence) || 1)),
      client_timestamp: new Date().toISOString(),
      sequence: session.sequence++,
      metadata,
    };
    session.queue.push(event);
    session.ctx?.onEvent?.({ ...event, local_only: true });
    if (eventType.includes("CAMERA") || eventType === "MULTIPLE_FACES_DETECTED") flush();
    else scheduleFlush();
    publish({ lastEvent: eventType });
  }

  function scheduleFlush() {
    if (session.intervalTimer) return;
    session.intervalTimer = setTimeout(() => {
      session.intervalTimer = null;
      flush();
    }, 900);
  }

  async function flush() {
    if (!session.queue.length || !session.ctx) return;
    const batch = session.queue.splice(0, 50);
    const ok = sendBatch(batch);
    if (!ok) session.queue.unshift(...batch);
    if (session.queue.length > 200) session.queue = session.queue.slice(-200);
    publish();
  }

  function sendBatch(batch) {
    if (session.socketReady && session.socket?.readyState === WebSocket.OPEN) {
      session.socket.send(JSON.stringify({ type: "events", events: batch }));
      session.eventsSent += batch.length;
      return true;
    }
    restPost(`/attempts/${session.attemptId}/events/`, { events: batch })
      .then(() => {
        session.eventsSent += batch.length;
        publish();
      })
      .catch(() => {
        session.queue.unshift(...batch);
      });
    return true; // already handed to the REST fallback
  }

  /* ------------------------------------------------------------------ transport */

  async function restPost(path, body) {
    const token = session.ctx?.getAccess?.() || "";
    const response = await fetch(`/api/v1${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json().catch(() => ({}));
  }

  async function connectSocket() {
    if (!session.active || !session.ctx || session.socketDisabled) return;
    try {
      const ticket = await restPost(`/attempts/${session.attemptId}/ws-ticket/`, {});
      if (!session.active) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const socket = new WebSocket(`${proto}://${location.host}/ws/attempts/${session.attemptId}/events/?ticket=${encodeURIComponent(ticket.ticket)}`);
      session.socket = socket;
      socket.addEventListener("open", () => {
        session.socketReady = true;
        session.reconnectDelay = 1000;
        emit("RECONNECTED", { transport: "websocket" }, 1, { force: true });
        flush();
        publish();
      });
      socket.addEventListener("message", (message) => {
        let data = null;
        try {
          data = JSON.parse(message.data);
        } catch (_) {
          return;
        }
        if (data.type === "snapshot_request") captureSnapshot("request");
        if (data.type === "presence" && data.presence) applyPresence(data.presence);
        if (data.type === "live_preview") armLivePreview(data.seconds || 30);
        if (data.type === "live_preview_stop") stopLivePreview();
        if (data.type === "closed") stop("server_closed");
        if (data.type === "ack" && Array.isArray(data.accepted)) {
          session.eventsSent += data.accepted.length;
          publish();
        }
      });
      socket.addEventListener("close", (event) => {
        session.socketReady = false;
        session.socket = null;
        publish();
        if (!session.active) return;
        if (event.code === 4410 || event.code === 4401 || event.code === 4404) {
          publish({ note: "socket_closed_permanently" });
          return;
        }
        if (event.code !== 4000) emit("CONNECTION_INTERRUPTED", { transport: "websocket", code: event.code }, 1, { force: true });
        session.socketFailures += 1;
        if (session.socketFailures >= 3) {
          session.socketDisabled = true;
          publish();
          return;
        }
        scheduleReconnect();
      });
    } catch (_) {
      session.socketFailures += 1;
      if (session.socketFailures >= 3) {
        // Host without WebSocket support (WSGI-only): keep monitoring through REST.
        session.socketDisabled = true;
        emit("MONITORING_DEGRADED", { reason: "websocket_unavailable" }, 1, { force: true });
        publish();
        return;
      }
      emit("MONITORING_DEGRADED", { reason: "ws_ticket_failed" });
      scheduleReconnect();
    }
  }

  function scheduleReconnect() {
    if (!session.active || session.reconnectTimer) return;
    session.reconnectTimer = setTimeout(() => {
      session.reconnectTimer = null;
      connectSocket();
    }, session.reconnectDelay);
    session.reconnectDelay = Math.min(15000, session.reconnectDelay * 1.7);
  }

  /* ------------------------------------------------------------------ presence */

  function presenceBody() {
    const signal = session.lastFaceSignal;
    const fresh = signal && Date.now() - signal.at < 8000;
    return {
      face_present: fresh ? Boolean(signal.present) : Boolean(session.facePresent),
      face_count: session.faceCount,
      camera: session.cameraState,
      source: signal?.source || session.faceSupported || "unknown",
      confidence: signal?.confidence ?? null,
    };
  }

  function applyPresence(state) {
    if (!state) return false;
    const was = Boolean(session.presence?.paused);
    session.presence = state;
    const now = Boolean(state.paused);
    if (now !== was) {
      if (now) session.presenceTimer && armPresenceTimer(true);
      else session.presenceTimer && armPresenceTimer(false);
      session.ctx?.onPresence?.(state, { changed: true, wasPaused: was });
    }
    publish();
    return now;
  }

  async function reportPresence() {
    if (!session.active || session.ctx?.monitoringMode !== "camera") return;
    const body = presenceBody();
    if (session.socketReady && session.socket?.readyState === WebSocket.OPEN) {
      session.socket.send(JSON.stringify({ type: "presence", ...body }));
      session.lastPresenceAt = Date.now();
      return;
    }
    try {
      const token = session.ctx?.getAccess?.() || "";
      const response = await fetch(`/api/v1/attempts/${session.attemptId}/presence/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      if (response.status === 409) {
        stop("server_closed");
        return;
      }
      if (!response.ok) {
        session.presenceFailures += 1;
        return;
      }
      session.presenceFailures = 0;
      const data = await response.json();
      applyPresence(data.presence);
      session.lastPresenceAt = Date.now();
    } catch (_) {
      session.presenceFailures += 1;
    }
  }

  function armPresenceTimer(paused) {
    clearInterval(session.presenceTimer);
    session.presenceTimer = setInterval(reportPresence, paused ? PRESENCE_FAST_MS : PRESENCE_POST_MS);
  }

  function startPresenceLoop() {
    if (session.ctx?.monitoringMode !== "camera") return;
    // Report right away so the gate state (possibly paused from before a reload)
    // reaches the UI before the student can answer anything.
    reportPresence();
    armPresenceTimer(Boolean(session.presence?.paused));
  }

  async function resumeNow() {
    const token = session.ctx?.getAccess?.() || "";
    const response = await fetch(`/api/v1/attempts/${session.attemptId}/presence/resume/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({}),
    });
    const data = await response.json().catch(() => ({}));
    if (data.presence) applyPresence(data.presence);
    // Ask the server again with a fresh frame before promising anything.
    await checkFace();
    await reportPresence();
    return { resumed: Boolean(data.resumed), detail: data.detail || "" };
  }

  async function pollSnapshotRequests() {
    if (!session.active || session.ctx?.monitoringMode !== "camera") return;
    try {
      const token = session.ctx?.getAccess?.() || "";
      const response = await fetch(`/api/v1/attempts/${session.attemptId}/snapshot-request/`, {
        headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data.requested) captureSnapshot("request");
      if (data.live_preview_seconds) armLivePreview(data.live_preview_seconds);
    } catch (_) {}
  }

  /* ------------------------------------------------------------------ camera */

  /* Camera recovery: a track can end (USB camera unplugged, OS sleep, another app
     grabbing the device) or a permission can be granted late. Both are retried with
     a backoff so a student never has to reload the exam page. */
  const CAMERA_RETRY_MS = [2000, 4000, 8000, 15000, 30000];

  async function retryCamera() {
    if (!session.active || session.ctx?.monitoringMode !== "camera") return false;
    if (session.cameraRetryTimer) return false;
    const attempt = session.cameraRetries || 0;
    const delay = CAMERA_RETRY_MS[Math.min(attempt, CAMERA_RETRY_MS.length - 1)];
    session.cameraRetries = attempt + 1;
    publish({ cameraRetryingIn: delay });
    session.cameraRetryTimer = setTimeout(async () => {
      session.cameraRetryTimer = null;
      if (!session.active || session.stream) return;
      const ok = await startCamera();
      if (ok) {
        session.cameraRetries = 0;
        scheduleSnapshots(session.ctx?.snapshotInterval);
        if (!session.faceTimer) session.faceTimer = setInterval(checkFace, FACE_CHECK_MS);
        emit("CAMERA_RESTORED", { after_attempts: attempt + 1 }, 1, { force: true });
        publish();
      }
    }, delay);
    return true;
  }

  /* A student can also nudge it by hand (button in the proctor panel). */
  async function restartCamera() {
    if (!session.active) return false;
    clearTimeout(session.cameraRetryTimer);
    session.cameraRetryTimer = null;
    session.cameraRetries = 0;
    if (session.stream) return false;
    return retryCamera();
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      session.cameraState = "unavailable";
      emit("CAMERA_PERMISSION_LOST", { reason: "unsupported_browser" }, 1, { force: true });
      publish();
      return false;
    }
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: Boolean(session.ctx.audioMonitoring),
      });
    } catch (error) {
      session.cameraState = error?.name === "NotAllowedError" ? "denied" : "unavailable";
      emit("CAMERA_PERMISSION_LOST", { reason: error?.name || "getUserMedia_failed" }, 1, { force: true });
      publish();
      // NotAllowedError is retried too: browsers let the user grant access from
      // the address-bar icon after the first refusal, and a reload would lose answers.
      retryCamera();
      return false;
    }
    session.cameraState = "ok";
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("aria-hidden", "true");
    video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;inset-block-start:0;inset-inline-start:0";
    document.body.appendChild(video);
    video.srcObject = session.stream;
    session.video = video;
    try {
      await video.play();
    } catch (_) {
      /* autoplay can be blocked briefly; frames will follow once playing */
    }
    session.canvas = document.createElement("canvas");
    session.canvas.width = SNAPSHOT_WIDTH;
    session.canvas.height = SNAPSHOT_HEIGHT;
    session.canvasCtx = session.canvas.getContext("2d", { willReadFrequently: true });

    for (const track of session.stream.getTracks()) {
      track.addEventListener("ended", () => {
        session.cameraState = "interrupted";
        emit("CAMERA_INTERRUPTED", { kind: track.kind }, 1, { force: true });
        session.stream = null;
        stopAudioMeter();
        publish();
        retryCamera();
      });
    }
    session.ctx.onStream?.(session.stream);
    if (session.ctx.audioMonitoring && session.stream.getAudioTracks().length) startAudioMeter();
    await detectFaceSupport();
    publish();
    return true;
  }

  function stopCamera() {
    session.stream?.getTracks().forEach((track) => track.stop());
    session.stream = null;
    if (session.video) {
      session.video.srcObject = null;
      session.video.remove();
      session.video = null;
    }
    stopAudioMeter();
    session.cameraState = "off";
    publish();
  }

  async function detectFaceSupport() {
    if ("FaceDetector" in window) {
      try {
        session.faceDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 4 });
        session.faceSupported = "shape";
        return;
      } catch (_) {
        session.faceDetector = null;
      }
    }
    // Firefox/Safari and most managed Chrome builds do not ship FaceDetector.
    // Falling back keeps the gate usable everywhere: a downsampled luminance
    // grid tells "nothing in frame / lens covered" apart from "a person moved
    // in front of the camera" without uploading anything.
    session.faceSupported = session.canvasCtx ? "heuristic" : "none";
  }

  /* Downsampled luminance grid. Cheap enough to run every second on a laptop
     and enough to notice that *something* occupies the frame. */
  function sampleGrid() {
    if (!session.canvasCtx) return null;
    try {
      const w = MOTION_GRID;
      const h = MOTION_GRID;
      const data = session.canvasCtx.getImageData(0, 0, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT).data;
      const stepX = Math.floor(SNAPSHOT_WIDTH / w);
      const stepY = Math.floor(SNAPSHOT_HEIGHT / h);
      const grid = new Float32Array(w * h);
      let total = 0;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const i = ((y * stepY) * SNAPSHOT_WIDTH + x * stepX) * 4;
          const v = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
          grid[y * w + x] = v;
          total += v;
        }
      }
      return { grid, mean: total / grid.length };
    } catch (_) {
      return null;
    }
  }

  function heuristicVerdict(sample) {
    if (!sample) return { present: null, confidence: 0 };
    const { grid, mean } = sample;
    // A covered lens or an empty dark room: almost no variance at all.
    let variance = 0;
    for (let i = 0; i < grid.length; i += 1) variance += (grid[i] - mean) ** 2;
    variance /= grid.length;
    const prev = session.motionPrev;
    session.motionPrev = grid;
    if (!prev || mean < 0.04) return { present: mean >= 0.04 ? null : false, confidence: 0.5, variance };
    let diff = 0;
    for (let i = 0; i < grid.length; i += 1) diff += Math.abs(grid[i] - prev[i]);
    diff /= grid.length;
    session.motionScore = Number(diff.toFixed(4));
    // Motion threshold is deliberately forgiving: the gate should only fire when
    // the frame is *static and empty*, not when the student sits still.
    const still = diff < 0.012;
    const structure = variance > 0.004;
    if (!still || !structure) {
      session.motionSince = session.motionSince || Date.now();
    }
    const sustained = session.motionSince && Date.now() - session.motionSince > MOTION_SUSTAINED_MS;
    return { present: still && !structure ? false : Boolean(sustained) || !still, confidence: still ? 0.55 : 0.7, variance, motion: diff };
  }

  function grabFrame() {
    if (!session.canvasCtx || !session.video || session.video.readyState < 2) return null;
    session.canvasCtx.drawImage(session.video, 0, 0, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT);
    return session.canvas;
  }

  function readBrightness() {
    if (!session.canvasCtx) return null;
    try {
      const sample = session.canvasCtx.getImageData(0, 0, SNAPSHOT_WIDTH, SNAPSHOT_HEIGHT);
      const data = sample.data;
      let total = 0;
      let count = 0;
      for (let i = 0; i < data.length; i += 160) {
        total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        count += 1;
      }
      return count ? Number((total / count / 255).toFixed(4)) : null;
    } catch (_) {
      return null;
    }
  }

  async function checkFace() {
    if (!session.active || session.cameraState !== "ok") return;
    grabFrame();
    const brightness = readBrightness();
    if (brightness !== null) {
      session.lastBrightness = brightness;
      if (brightness < OCCLUDED_BRIGHTNESS) emit("CAMERA_OCCLUDED", { brightness }, 0.8);
    }
    let verdict = null;
    if (session.faceDetector && session.video?.readyState >= 2) {
      try {
        const faces = await session.faceDetector.detect(session.video);
        const count = faces.length;
        verdict = { present: count > 0, count, confidence: 0.9, source: "shape" };
        const box = faces[0]?.boundingBox;
        if (box && session.video.videoWidth) {
          const cx = (box.x + box.width / 2) / session.video.videoWidth;
          const cy = (box.y + box.height / 2) / session.video.videoHeight;
          verdict.centered = !(cx < 0.16 || cx > 0.84 || cy < 0.12 || cy > 0.88);
          if (!verdict.centered) emit("FACE_OUT_OF_FRAME", { cx: Number(cx.toFixed(2)), cy: Number(cy.toFixed(2)) }, 0.6);
        }
      } catch (_) {
        session.faceDetector = null; // detector can fail on some frames; fall back silently
        session.faceSupported = session.canvasCtx ? "heuristic" : "none";
      }
    }
    if (!verdict) {
      const sample = sampleGrid();
      const result = heuristicVerdict(sample);
      verdict = { present: result.present, count: result.present ? 1 : 0, confidence: result.confidence, source: "heuristic", motion: result.motion };
    }
    if (verdict.present !== null) session.facePresent = verdict.present;
    session.faceCount = verdict.present === true ? Math.max(1, verdict.count || 1) : verdict.present === false ? 0 : session.faceCount;
    rememberFaceSignal(verdict);
    publish({ faceVerdict: verdict });
  }

  /* Kept separate so the presence heartbeat can read one shared verdict even when
     the detector skips a tick (tab throttling, slow device). */
  function rememberFaceSignal(verdict) {
    session.lastFaceSignal = { ...verdict, at: Date.now() };
  }

  /* ------------------------------------------------------------------ audio */

  function startAudioMeter() {
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      session.audioCtx = new AudioCtor();
      const source = session.audioCtx.createMediaStreamSource(session.stream);
      session.analyser = session.audioCtx.createAnalyser();
      session.analyser.fftSize = 512;
      session.analyserData = new Uint8Array(session.analyser.frequencyBinCount);
      source.connect(session.analyser);
      session.micState = "ok";
      sampleAudio();
    } catch (_) {
      session.micState = "unavailable";
    }
  }

  function sampleAudio() {
    if (!session.active || !session.analyser) return;
    session.analyser.getByteTimeDomainData(session.analyserData);
    let sum = 0;
    for (let i = 0; i < session.analyserData.length; i += 1) {
      const value = (session.analyserData[i] - 128) / 128;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / session.analyserData.length);
    session.audioLevel = Number(Math.min(1, rms * 4).toFixed(3));
    const now = Date.now();
    if (rms > 0.14) {
      if (!session.audioAboveSince) session.audioAboveSince = now;
      else if (now - session.audioAboveSince > 2000) emit("AUDIO_ACTIVITY_DETECTED", { rms: Number(rms.toFixed(3)) }, 0.5);
    } else {
      session.audioAboveSince = null;
    }
    publish();
    setTimeout(sampleAudio, 900);
  }

  function stopAudioMeter() {
    try {
      session.audioCtx?.close();
    } catch (_) {}
    session.audioCtx = null;
    session.analyser = null;
    session.micState = "off";
  }

  /* ------------------------------------------------------------------ snapshots */

  /* Live preview: while an instructor is watching this participant, the device
     streams a small frame roughly every second. Timed by the instructor session
     (``liveUntil``) and hard-capped so a forgotten tab cannot keep uploading. */
  const LIVE_PREVIEW_MS = 1200;
  const LIVE_PREVIEW_CAP_MS = 5 * 60 * 1000;

  async function captureLiveFrame() {
    if (!session.active || session.cameraState !== "ok" || !session.liveUntil) return null;
    if (Date.now() > session.liveUntil + LIVE_PREVIEW_CAP_MS) {
      session.liveUntil = null;
      publish();
      return null;
    }
    if (session.liveBusy) return null;
    session.liveBusy = true;
    try {
      const canvas = grabFrame();
      if (!canvas) return null;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.45));
      if (!blob) return null;
      const form = new FormData();
      form.append("frame", blob, "live.jpg");
      form.append("trigger", "live");
      form.append("captured_at", new Date().toISOString());
      if (session.faceCount !== null) form.append("face_count", String(session.faceCount));
      if (session.lastBrightness !== null) form.append("brightness", String(session.lastBrightness));
      const token = session.ctx?.getAccess?.() || "";
      const response = await fetch(`/api/v1/attempts/${session.attemptId}/snapshots/`, {
        method: "POST",
        headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: form,
      });
      if (!response.ok) return null;
      session.liveFramesSent = (session.liveFramesSent || 0) + 1;
      return await response.json().catch(() => null);
    } catch (_) {
      return null;
    } finally {
      session.liveBusy = false;
    }
  }

  function armLivePreview(seconds = 30) {
    session.liveUntil = Date.now() + Math.max(5, Number(seconds) || 30) * 1000;
    if (session.liveTimer) return;
    captureLiveFrame();
    session.liveTimer = setInterval(captureLiveFrame, LIVE_PREVIEW_MS);
    publish();
  }

  function stopLivePreview() {
    session.liveUntil = null;
    clearInterval(session.liveTimer);
    session.liveTimer = null;
    publish();
  }

  async function captureSnapshot(trigger = "interval") {
    if (!session.active || session.cameraState !== "ok") return null;
    const canvas = grabFrame();
    if (!canvas) return null;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", SNAPSHOT_QUALITY));
    if (!blob) return null;
    const form = new FormData();
    form.append("frame", blob, "frame.jpg");
    form.append("trigger", trigger);
    form.append("captured_at", new Date().toISOString());
    if (session.faceCount !== null) form.append("face_count", String(session.faceCount));
    if (session.lastBrightness !== null) form.append("brightness", String(session.lastBrightness));
    const token = session.ctx?.getAccess?.() || "";
    try {
      const response = await fetch(`/api/v1/attempts/${session.attemptId}/snapshots/`, {
        method: "POST",
        headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: form,
      });
      if (!response.ok) {
        if (response.status === 409) stop("server_closed");
        return null;
      }
      const payload = await response.json();
      session.snapshotsSent += 1;
      session.lastSnapshotAt = Date.now();
      session.ctx?.onSnapshot?.(payload);
      publish({ lastSnapshot: payload });
      return payload;
    } catch (_) {
      return null;
    }
  }

  function scheduleSnapshots(seconds) {
    clearInterval(session.snapshotTimer);
    if (!seconds) return;
    const interval = Math.max(20, Number(seconds) || 90) * 1000;
    session.snapshotTimer = setInterval(() => captureSnapshot("interval"), interval);
  }

  /* ------------------------------------------------------------------ browser signals */

  const listeners = [];

  function listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  }

  function bindBrowserSignals() {
    listen(document, "visibilitychange", () => {
      if (document.visibilityState === "hidden") emit("TAB_VISIBILITY_CHANGED", { state: "hidden" }, 1, { force: true });
      else emit("TAB_RETURNED", { state: "visible" }, 1, { force: true });
      publish();
    });
    listen(window, "blur", () => emit("WINDOW_FOCUS_LOST", { reason: "window_blur" }, 0.7));
    listen(window, "focus", () => emit("FOCUS_RESTORED", { reason: "window_focus" }, 1));
    listen(document, "fullscreenchange", () => {
      if (document.fullscreenElement) emit("FULLSCREEN_ENTERED", {}, 1);
      else emit("FULLSCREEN_EXITED", {}, 1);
      publish();
    });
    listen(window, "beforeunload", () => {
      if (session.socket?.readyState === WebSocket.OPEN) session.socket.close(4000);
    });
    // A reload during an exam is itself a signal.
    try {
      if (sessionStorage.getItem(`eg-reload:${session.attemptId}`)) {
        sessionStorage.removeItem(`eg-reload:${session.attemptId}`);
        emit("PAGE_RELOADED", { during_attempt: true }, 1, { force: true });
      } else {
        sessionStorage.setItem(`eg-reload:${session.attemptId}`, "1");
      }
    } catch (_) {}
  }

  function unbindBrowserSignals() {
    while (listeners.length) listeners.pop()();
  }

  async function enterFullscreen() {
    const target = document.documentElement;
    try {
      if (target.requestFullscreen) {
        session.fullscreenRef = target;
        await target.requestFullscreen({ navigationUI: "hide" });
      }
    } catch (_) {
      /* browsers may refuse without a user gesture; the exit is still reported */
    }
  }

  function exitFullscreen() {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  /* ------------------------------------------------------------------ lifecycle */

  async function start(ctx) {
    if (session.active) await stop("restart");
    session.ctx = ctx;
    session.attemptId = ctx.attemptId;
    session.active = true;
    session.queue = [];
    session.lastSentAt = {};
    session.eventsSent = 0;
    session.snapshotsSent = 0;
    session.lastSnapshotAt = 0;
    session.faceCount = null;
    session.lastBrightness = null;
    session.socketFailures = 0;
    session.socketDisabled = false;
    session.faceMissingSince = null;
    session.multiFaceSince = null;
    publish();
    bindBrowserSignals();
    emit("MONITORING_STARTED", { mode: ctx.monitoringMode || "browser" }, 1, { force: true });
    const cameraOk = ctx.monitoringMode === "camera" ? await startCamera() : true;
    if (cameraOk && ctx.monitoringMode === "camera") {
      scheduleSnapshots(ctx.snapshotInterval);
      setTimeout(() => captureSnapshot("consent"), 1500);
      session.faceTimer = setInterval(checkFace, FACE_CHECK_MS);
    }
    if (ctx.monitoringMode === "camera" || ctx.audioMonitoring) {
      session.micState = ctx.audioMonitoring ? session.micState : "off";
    }
    await connectSocket();
    session.heartbeatTimer = setInterval(() => {
      if (session.socketReady && session.socket?.readyState === WebSocket.OPEN) {
        session.socket.send(JSON.stringify({ type: "heartbeat", camera: session.cameraState, microphone: session.micState, face_present: session.facePresent, face_count: session.faceCount }));
      } else {
        flush();
        if (session.socketDisabled) pollSnapshotRequests();
      }
    }, HEARTBEAT_MS);
    session.flushTimer = setInterval(flush, FLUSH_MS);
    if (ctx.monitoringMode === "camera") {
      if (ctx.initialPresence) session.presence = ctx.initialPresence;
      startPresenceLoop();
    }
    publish();
    return status();
  }

  async function stop(reason = "user") {
    if (!session.active) return;
    session.active = false;
    session.queue = [];
    clearInterval(session.snapshotTimer);
    clearInterval(session.faceTimer);
    clearInterval(session.heartbeatTimer);
    clearInterval(session.flushTimer);
    clearInterval(session.presenceTimer);
    clearInterval(session.liveTimer);
    clearTimeout(session.cameraRetryTimer);
    session.presenceTimer = null;
    session.liveTimer = null;
    session.cameraRetryTimer = null;
    session.liveUntil = null;
    clearTimeout(session.reconnectTimer);
    clearTimeout(session.intervalTimer);
    session.snapshotTimer = session.faceTimer = session.heartbeatTimer = session.flushTimer = null;
    session.reconnectTimer = session.intervalTimer = null;
    unbindBrowserSignals();
    try {
      if (session.socket?.readyState === WebSocket.OPEN) session.socket.close(4000);
    } catch (_) {}
    session.socket = null;
    session.socketReady = false;
    stopCamera();
    if (reason !== "server_closed") exitFullscreen();
    publish({ stopped: true, reason });
    session.ctx?.onStop?.(reason);
    session.ctx = null;
  }

  window.ExamGuardProctor = {
    start,
    stop,
    status,
    captureSnapshot,
    resumeNow,
    reportPresence,
    armLivePreview,
    stopLivePreview,
    restartCamera,
    getPresence: () => session.presence,
    requestFullscreen: enterFullscreen,
    exitFullscreen: () => exitFullscreen(),
    mountPreview(container, stream) {
      if (!container) return;
      container.innerHTML = "";
      const video = document.createElement("video");
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.className = "proctor-preview-video";
      video.srcObject = stream || session.stream;
      container.appendChild(video);
      video.play().catch(() => {});
    },
  };
})();
