import type { Emit } from "./types";

/** Browser-level signals only. JavaScript cannot see other applications or OS activity. */
export function attachBrowserMonitors(emit: Emit): () => void {
  let hiddenAt: number | null = null;
  let blurAt: number | null = null;
  let offlineAt: number | null = null;
  let blurTimer = 0;

  const onVisibility = () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      emit("TAB_VISIBILITY_CHANGED", 1, { state: "hidden" });
    } else {
      emit("TAB_RETURNED", 1, { away_ms: hiddenAt === null ? null : Date.now() - hiddenAt });
      hiddenAt = null;
    }
  };
  const onBlur = () => {
    window.clearTimeout(blurTimer);
    // short debounce; a hidden tab also blurs, which visibilitychange already reports
    blurTimer = window.setTimeout(() => {
      if (!document.hasFocus() && !document.hidden) {
        blurAt = Date.now();
        emit("WINDOW_FOCUS_LOST", 1, {});
      }
    }, 300);
  };
  const onFocus = () => {
    window.clearTimeout(blurTimer);
    if (blurAt !== null) {
      emit("FOCUS_RESTORED", 1, { away_ms: Date.now() - blurAt });
      blurAt = null;
    }
  };
  const onFullscreen = () => emit(document.fullscreenElement ? "FULLSCREEN_ENTERED" : "FULLSCREEN_EXITED", 1, {});
  const onOffline = () => {
    offlineAt = Date.now();
    emit("CONNECTION_INTERRUPTED", 1, { state: "offline" });
  };
  const onOnline = () => {
    emit("RECONNECTED", 1, { offline_ms: offlineAt === null ? null : Date.now() - offlineAt });
    offlineAt = null;
  };

  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("fullscreenchange", onFullscreen);
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onFocus);
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  return () => {
    window.clearTimeout(blurTimer);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("fullscreenchange", onFullscreen);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("offline", onOffline);
    window.removeEventListener("online", onOnline);
  };
}
