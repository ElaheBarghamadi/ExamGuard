"""Event taxonomy. Severity and source module are assigned HERE (server side), never taken from clients."""
# type -> (severity, source_module)
EVENT_META = {
    "FACE_NOT_DETECTED": ("medium", "face"),
    "MULTIPLE_FACES_DETECTED": ("high", "face"),
    "FACE_OUT_OF_FRAME": ("low", "face"),
    "FACE_PRESENCE_RESTORED": ("info", "face"),
    "CAMERA_INTERRUPTED": ("high", "camera"),
    "CAMERA_OCCLUDED": ("medium", "camera"),
    "CAMERA_PERMISSION_LOST": ("high", "camera"),
    "CAMERA_RESTORED": ("info", "camera"),
    "TAB_VISIBILITY_CHANGED": ("medium", "browser"),
    "TAB_RETURNED": ("info", "browser"),
    "WINDOW_FOCUS_LOST": ("low", "browser"),
    "FOCUS_RESTORED": ("info", "browser"),
    "FULLSCREEN_EXITED": ("medium", "browser"),
    "FULLSCREEN_ENTERED": ("info", "browser"),
    "PAGE_RELOADED": ("low", "browser"),
    "CONNECTION_INTERRUPTED": ("low", "network"),
    "RECONNECTED": ("info", "network"),
    "MONITORING_STARTED": ("info", "system"),
    "MONITORING_DEGRADED": ("low", "system"),
    "AUDIO_ACTIVITY_DETECTED": ("low", "audio"),
    "MICROPHONE_DISCONNECTED": ("medium", "audio"),
    # server-generated only (clients may not submit these)
    "IP_ADDRESS_CHANGED": ("medium", "network"),
    "SHARED_IP_SESSIONS": ("low", "network"),
    "UNUSUAL_ANSWER_TIMING": ("low", "behavior"),
    "REPEATED_ANSWER_CHANGES": ("low", "behavior"),
    "ANSWER_SIMILARITY_FLAG": ("medium", "behavior"),
    "ATTEMPT_EXPIRED_NO_PRESENCE": ("high", "face"),
}
SERVER_ONLY = {"IP_ADDRESS_CHANGED", "SHARED_IP_SESSIONS", "UNUSUAL_ANSWER_TIMING", "REPEATED_ANSWER_CHANGES", "ANSWER_SIMILARITY_FLAG", "ATTEMPT_EXPIRED_NO_PRESENCE"}
CLIENT_EVENT_TYPES = [t for t in EVENT_META if t not in SERVER_ONLY]
EVENT_TYPES = list(EVENT_META)
SEVERITIES = ["info", "low", "medium", "high"]
CAMERA_STATES = {"off", "ok", "interrupted", "denied", "unavailable"}
MIC_STATES = {"off", "ok", "unavailable"}
