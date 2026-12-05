import { useEffect, useState } from "react";

import { MonitoringEngine } from "./engine";
import type { MonitorStatus } from "./types";

const INITIAL: MonitorStatus = { camera: "off", connection: "connecting", fullscreen: !!document.fullscreenElement, detector: "off", microphone: "off" };

export function useMonitoring(attemptId: string | undefined, mode: "off" | "browser" | "camera" | undefined, active: boolean, audio = false): MonitorStatus {
  const [status, setStatus] = useState<MonitorStatus>(INITIAL);
  useEffect(() => {
    if (!active || !attemptId || !mode || mode === "off") return;
    const engine = new MonitoringEngine({ attemptId, mode, audio, onStatus: setStatus });
    void engine.start();
    return () => engine.stop();
  }, [attemptId, mode, active, audio]);
  return status;
}
