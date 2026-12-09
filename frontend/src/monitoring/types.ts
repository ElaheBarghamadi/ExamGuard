export type MonitoringMode = "browser" | "camera";
export type CameraStatus = "off" | "ok" | "interrupted" | "denied" | "unavailable";
export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "closed";
export type DetectorStatus = "off" | "active" | "unavailable";
export type MicStatus = "off" | "ok" | "unavailable";

export interface MonitorStatus {
  camera: CameraStatus;
  connection: ConnectionStatus;
  fullscreen: boolean;
  detector: DetectorStatus;
  microphone: MicStatus;
}

export type Emit = (type: string, confidence: number, metadata?: Record<string, unknown>) => void;

export interface WireEvent {
  client_event_id: string;
  event_type: string;
  confidence: number;
  client_timestamp: string;
  sequence: number;
  metadata: Record<string, unknown>;
}

export interface Ack {
  accepted: string[];
  duplicates: string[];
  rejected: { id: string | null; error: string }[];
}
