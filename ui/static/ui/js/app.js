(() => {
  "use strict";

  const API = "/api/v1";
  const app = document.getElementById("app");
  const modalRoot = document.getElementById("modal-root");
  const toastRegion = document.getElementById("toast-region");

  const state = {
    user: null,
    route: { name: "landing" },
    demo: false,
    currentAttempt: null,
    questionIndex: 0,
    serverOffset: 0,
    timer: null,
    monitorTimer: null,
    calendar: null,
    statsDays: 30,
    saveTimer: null,
    saveSequence: 0,
    lastFocused: null,
    returnTo: null,
    exams: [],
    proctorActive: false,
    proctorSecure: false,
    proctorStatus: null,
    proctorLog: [],
    monitorSocket: null,
    snapshotTick: 0,
  };

  const icons = {
    shield: '<path d="M12 3 20 6v6c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6z"/><path d="m8.5 12 2.2 2.2 4.8-5"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
    sparkles: '<path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2z"/><path d="m5 14 .8 2.2L8 17l-2.2.8L5 20l-.8-2.2L2 17l2.2-.8z"/><path d="m19 13 .7 1.8 1.8.7-1.8.7L19 18l-.7-1.8-1.8-.7 1.8-.7z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
    chart: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="m8 15 3-4 3 2 4-6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>',
    unlock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
    monitor: '<rect x="3" y="3" width="18" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M16 3v3a2 2 0 0 0 2 2h3"/><path d="M8 21v-3a2 2 0 0 0-2-2H3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
    trending: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    x: '<path d="m18 6-12 12M6 6l12 12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/>',
    clipboard: '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2"/><path d="m9 13 2 2 4-4"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    wifi: '<path d="M5 12.5a11 11 0 0 1 14 0"/><path d="M8.5 16a6 6 0 0 1 7 0"/><path d="M2 8.5a16 16 0 0 1 20 0"/><circle cx="12" cy="20" r="1"/>',
    camera: '<path d="m14.5 4-1.7 2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.8z"/><circle cx="12" cy="13" r="4"/>',
    mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2"/><path d="M12 19v3M8 22h8"/>',
    alert: '<path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.63 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.64 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.63h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.37 9v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/>',
    home: '<path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9"/><path d="M9 21v-8h6v8"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14-5L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14 5l3-3"/><path d="M21 20v-5h-5"/>',
    filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5z"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4"/><path d="M12 17h.01"/>',
    play: '<path d="m8 5 11 7-11 7z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/>',
    fingerprint: '<path d="M12 11a2 2 0 0 0-2 2c0 3-1 5-2 7"/><path d="M14 13c0 4-1 7-3 9"/><path d="M8 13a4 4 0 0 1 8 0c0 2-.2 4-1 6"/><path d="M5 8a8 8 0 0 1 14 0"/><path d="M4 5a12 12 0 0 1 16 0"/>',
    server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="m8.2 13-1.2 9 5-3 5 3-1.2-9"/>',
    trending: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  };

  const eventLabels = {
    FACE_NOT_DETECTED: "عدم تشخیص چهره",
    MULTIPLE_FACES_DETECTED: "تشخیص چند چهره",
    FACE_OUT_OF_FRAME: "خروج چهره از کادر",
    CAMERA_INTERRUPTED: "قطع دوربین",
    CAMERA_OCCLUDED: "پوشیده شدن دوربین",
    CAMERA_PERMISSION_LOST: "لغو مجوز دوربین",
    TAB_VISIBILITY_CHANGED: "تغییر تب",
    TAB_RETURNED: "بازگشت به تب",
    WINDOW_FOCUS_LOST: "خروج تمرکز",
    FOCUS_RESTORED: "بازگشت تمرکز",
    FULLSCREEN_EXITED: "خروج از تمام صفحه",
    FULLSCREEN_ENTERED: "ورود به تمام صفحه",
    PAGE_RELOADED: "بارگذاری مجدد",
    CONNECTION_INTERRUPTED: "قطع اتصال",
    RECONNECTED: "اتصال مجدد",
    MONITORING_STARTED: "شروع پایش",
    MONITORING_DEGRADED: "افت کیفیت پایش",
    AUDIO_ACTIVITY_DETECTED: "فعالیت صوتی",
    MICROPHONE_DISCONNECTED: "قطع میکروفون",
    IP_ADDRESS_CHANGED: "تغییر آدرس IP",
    SHARED_IP_SESSIONS: "IP مشترک",
    UNUSUAL_ANSWER_TIMING: "زمان پاسخ غیرمعمول",
    REPEATED_ANSWER_CHANGES: "تغییر مکرر پاسخ",
    ANSWER_SIMILARITY_FLAG: "شباهت پاسخها",
  };

  const examStatus = {
    draft: { label: "پیش‌نویس", className: "badge-neutral" },
    published: { label: "منتشرشده", className: "badge-success" },
    archived: { label: "بایگانی", className: "badge-warning" },
  };

  const attemptStatus = {
    in_progress: { label: "در حال انجام", className: "badge-primary" },
    submitted: { label: "ثبت‌شده", className: "badge-success" },
    expired: { label: "پایان زمان", className: "badge-warning" },
  };

  const riskLevels = {
    low: { label: "کم", className: "badge-success", color: "var(--success)" },
    medium: { label: "متوسط", className: "badge-warning", color: "var(--warning)" },
    high: { label: "زیاد", className: "badge-danger", color: "var(--danger)" },
  };

  const roleLabels = {
    student: "دانشجو",
    instructor: "مدرس",
    admin: "مدیر",
  };

  const questionTypeLabels = {
    mcq: "چندگزینه‌ای",
    true_false: "درست / نادرست",
    short: "پاسخ کوتاه",
    descriptive: "تشریحی",
  };

  const monitoringLabels = {
    off: "بدون پایش",
    browser: "پایش مرورگر",
    camera: "پایش مرورگر و دوربین",
  };

  function icon(name, className = "") {
    return `<svg class="icon ${className}" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.info}</svg>`;
  }

  function esc(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function num(value) {
    const n = Number(value || 0);
    return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(n);
  }

  function decimal(value) {
    return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(Number(value || 0));
  }

  function date(value, withTime = true) {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    const J = window.Jalali;
    if (!J) {
      return new Intl.DateTimeFormat("fa-IR", withTime
        ? { dateStyle: "medium", timeStyle: "short" }
        : { dateStyle: "medium" }).format(d);
    }
    const day = J.format(d, "long");
    if (!withTime) return day;
    const time = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }).format(d);
    return `${day} · ${time}`;
  }

  function timeAgo(value) {
    if (!value) return "—";
    const diff = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
    if (diff < 60) return "همین حالا";
    if (diff < 3600) return `${num(Math.floor(diff / 60))} دقیقه پیش`;
    if (diff < 86400) return `${num(Math.floor(diff / 3600))} ساعت پیش`;
    return `${num(Math.floor(diff / 86400))} روز پیش`;
  }

  function initials(name = "") {
    const parts = String(name).trim().split(/\s+/).slice(0, 2);
    return parts.map((p) => p[0] || "").join("") || "؟";
  }

  function brand() {
    return `<a class="brand" href="#/" aria-label="آزمون‌گارد، صفحه اصلی">
      <span class="brand-mark">${icon("shield")}</span>
      <span class="brand-copy"><strong>آزمون‌گارد</strong><small>EXAMGUARD</small></span>
    </a>`;
  }

  function badge(text, className = "badge-neutral") {
    return `<span class="badge ${className}">${esc(text)}</span>`;
  }

  function statusBadge(status) {
    const item = examStatus[status] || attemptStatus[status] || { label: status, className: "badge-neutral" };
    return badge(item.label, item.className);
  }

  function riskBadge(level) {
    const item = riskLevels[level] || { label: "نامشخص", className: "badge-neutral" };
    return badge(`ریسک ${item.label}`, item.className);
  }

  function toast(message, type = "success", title = "") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.innerHTML = `<span class="toast-icon">${icon(type === "error" ? "alert" : type === "warning" ? "info" : "check")}</span>
      <div><strong>${esc(title || (type === "error" ? "انجام نشد" : type === "warning" ? "توجه" : "انجام شد"))}</strong><p>${esc(message)}</p></div>`;
    toastRegion.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      setTimeout(() => el.remove(), 180);
    }, 4200);
  }

  function getTokens() {
    try {
      return {
        access: sessionStorage.getItem("eg-access") || "",
        refresh: sessionStorage.getItem("eg-refresh") || "",
      };
    } catch (_) {
      return { access: "", refresh: "" };
    }
  }

  function setTokens(access, refresh) {
    try {
      sessionStorage.setItem("eg-access", access);
      if (refresh) sessionStorage.setItem("eg-refresh", refresh);
    } catch (_) {}
  }

  function clearTokens() {
    try {
      sessionStorage.removeItem("eg-access");
      sessionStorage.removeItem("eg-refresh");
    } catch (_) {}
  }

  let refreshPromise = null;

  async function refreshTokens() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const { refresh } = getTokens();
      if (!refresh) throw new Error("no refresh token");
      const res = await fetch(`${API}/auth/token/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
      if (!res.ok) throw new Error("refresh failed");
      const data = await res.json();
      setTokens(data.access, data.refresh || refresh);
      return data.access;
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  async function api(path, options = {}) {
    const { auth = true, retry = true, ...rest } = options;
    const headers = { Accept: "application/json", ...(rest.headers || {}) };
    const isFormData = typeof FormData !== "undefined" && rest.body instanceof FormData;
    if (rest.body !== undefined && rest.body !== null && !isFormData) {
      headers["Content-Type"] = "application/json";
    }
    const token = getTokens().access;
    if (auth && token) headers.Authorization = `Bearer ${token}`;

    let response = await fetch(`${API}${path}`, { ...rest, headers });
    if (response.status === 401 && auth && retry && token) {
      try {
        const newToken = await refreshTokens();
        headers.Authorization = `Bearer ${newToken}`;
        response = await fetch(`${API}${path}`, { ...rest, headers });
      } catch (_) {
        clearTokens();
        state.user = null;
        location.hash = "#/login";
        throw new Error("نشست شما منقضی شده است. دوباره وارد شوید.");
      }
    }

    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (_) { data = { detail: text }; }
    }
    if (!response.ok) {
      const error = new Error(errorMessage(data) || `خطای ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  function errorMessage(data) {
    if (!data) return "";
    if (typeof data.detail === "string") return data.detail;
    if (typeof data.code === "string" && data.detail) return data.detail;
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return first[0];
    if (typeof first === "string") return first;
    return "درخواست انجام نشد. لطفاً دوباره تلاش کنید.";
  }

  function navigate(path) {
    if (location.hash === `#${path}`) render();
    else location.hash = path;
  }

  function parseRoute() {
    const raw = location.hash.replace(/^#/, "") || "/";
    const [path, query = ""] = raw.split("?");
    const parts = path.split("/").filter(Boolean);
    return {
      name: parts[0] || "landing",
      id: parts[1] || null,
      sub: parts[2] || null,
      query: new URLSearchParams(query),
    };
  }

  function requireUser() {
    if (!state.user) {
      navigate("#/login");
      return false;
    }
    return true;
  }

  function applyTheme(theme = localStorage.getItem("eg-theme") || "dark") {
    localStorage.setItem("eg-theme", theme);
    const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeChoice === theme);
    });
    const toggle = document.getElementById("theme-toggle");
    if (toggle) toggle.innerHTML = icon(dark ? "sun" : "moon");
  }

  function cycleTheme() {
    const current = localStorage.getItem("eg-theme") || "system";
    const isDark = document.documentElement.dataset.theme === "dark";
    applyTheme(isDark ? "light" : "dark");
  }

  function setDensity(density) {
    localStorage.setItem("eg-density", density);
    document.documentElement.dataset.density = density;
    document.querySelectorAll("[data-density-choice]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.densityChoice === density);
    });
  }

  function setReducedMotion(enabled) {
    localStorage.setItem("eg-reduce-motion", String(enabled));
    if (enabled) document.documentElement.dataset.motion = "reduced";
    else delete document.documentElement.dataset.motion;
  }

  function clearPageTimers() {
    if (state.proctorActive) {
      window.ExamGuardProctor?.stop("route_change");
      state.proctorActive = false;
    }
    clearInterval(state.timer);
    clearInterval(state.monitorTimer);
    clearInterval(state.liveWallTimer);
    closeLiveWatch();
    clearTimeout(state.saveTimer);
    state.timer = null;
    state.monitorTimer = null;
    state.liveWallTimer = null;
    document.body.classList.remove("presence-paused");
    document.documentElement.classList.remove("presence-paused");
  }

  async function render() {
    clearPageTimers();
    const route = parseRoute();
    state.route = route;
    closeModal();
    document.body.classList.remove("sidebar-open");

    if (!state.user && !["landing", "login", "register", "demo", "join"].includes(route.name)) {
      state.returnTo = location.hash || "#/dashboard";
      navigate("#/login");
      return;
    }
    if (state.user && ["login", "register"].includes(route.name)) {
      navigate("#/dashboard");
      return;
    }

    const titles = {
      landing: "آزمون آنلاین، با آرامش و اطمینان",
      login: "ورود به آزمون‌گارد",
      register: "ساخت حساب دانشجویی",
      dashboard: "داشبورد",
      exams: "آزمون‌ها",
      attempts: "تلاش‌های من",
      monitor: "پایش زنده",
      calendar: "تقویم",
      stats: "آمار",
      reports: "گزارش‌ها",
      report: "گزارش شرکت‌کننده",
      settings: "تنظیمات",
      users: "مدیریت کاربران",
      demo: "پیش‌نمایش پنل",
      join: "شرکت در آزمون",
    };
    document.title = `${titles[route.name] || "آزمون‌گارد"} | آزمون‌گارد`;

    try {
      switch (route.name) {
        case "landing": renderLanding(); break;
        case "login": renderAuth("login"); break;
        case "register": renderAuth("register"); break;
        case "demo": renderDemo(); break;
        case "join": if (route.id) await renderJoin(route.id); else renderNotFound(); break;
        case "dashboard": if (requireUser()) await renderDashboard(); break;
        case "exams":
          if (requireUser()) {
            if (route.id && route.sub === "network-report") await renderNetworkReport(route.id);
            else if (route.id) await renderExamDetail(route.id);
            else await renderExams();
          }
          break;
        case "attempts":
          if (requireUser()) {
            if (route.id) await renderAttempt(route.id);
            else await renderAttempts();
          }
          break;
        case "monitor": if (requireUser()) await renderMonitor(route.id); break;
        case "calendar": if (requireUser()) await renderCalendarPage(); break;
        case "stats": if (requireUser()) await renderStatistics(); break;
        case "reports": if (requireUser()) await renderReports(); break;
        case "report": if (requireUser()) await renderReport(route.id); break;
        case "settings": if (requireUser()) renderSettings(); break;
        case "users": if (requireUser()) renderUsers(); break;
        default: renderNotFound();
      }
    } catch (error) {
      console.error(error);
      app.innerHTML = renderShell(`
        <div class="empty-state">
          <div>
            <div class="empty-icon">${icon("alert")}</div>
            <h3>مشکلی پیش آمد</h3>
            <p>${esc(error.message || "دریافت اطلاعات انجام نشد.")}</p>
            <button class="btn btn-primary" data-action="reload">تلاش دوباره</button>
          </div>
        </div>`, "dashboard", "خطا", "ارتباط با سرور برقرار نشد");
    }
  }

  function renderLanding() {
    app.innerHTML = `
      <div class="landing-main">
        <header class="site-header">
          <nav class="site-nav" aria-label="ناوبری اصلی">
            ${brand()}
            <div class="nav-links">
              <a href="#/" data-action="scroll-to" data-target="features">امکانات</a>
              <a href="#/" data-action="scroll-to" data-target="proctoring">نظارت زنده</a>
              <a href="#/" data-action="scroll-to" data-target="roles">برای چه کسانی؟</a>
              <a href="#/" data-action="scroll-to" data-target="ethics">اصول پایش</a>
            </div>
            <div class="nav-actions">
              <button class="icon-btn" data-action="theme-toggle" aria-label="تغییر پوسته">${icon("moon")}</button>
              <a class="btn btn-ghost" href="#/login">ورود</a>
              <a class="btn btn-primary" href="#/register">شروع رایگان ${icon("arrowLeft")}</a>
            </div>
          </nav>
        </header>

        <main id="main-content">
          <section class="hero">
            <div class="hero-copy">
              <div class="hero-badge"><span>${icon("sparkles")}</span> پایش هوشمند، تصمیم انسانی</div>
              <h1>آزمون آنلاین با <span class="gradient-text">نظارت کامل</span> و تصمیم انسانی</h1>
              <p class="hero-lead">دوربین، رویدادهای مرورگر، تحلیل شبکه و امتیاز ریسک — همه در یک پنل زنده. آزمون‌گارد نظارت را کامل می‌کند و تصمیم نهایی را به انسان می‌سپارد.</p>
              <div class="hero-actions">
                <a class="btn btn-primary btn-lg" href="#/register">ساخت حساب دانشجویی ${icon("arrowLeft")}</a>
                <a class="btn btn-lg" href="#/demo">مشاهده پنل نمایشی ${icon("play")}</a>
              </div>
              <div class="hero-proof">
                <span>${icon("checkCircle")} دوربین، میکروفون و مرورگر</span>
                <span>${icon("checkCircle")} امتیاز ریسک قابل‌توضیح</span>
                <span>${icon("checkCircle")} بدون نیاز به نصب</span>
              </div>
            </div>

            <div class="hero-visual" aria-hidden="true">
              <div class="mock-window">
                <div class="mock-topbar"><i class="mock-dot"></i><i class="mock-dot"></i><i class="mock-dot"></i><div class="mock-url"></div></div>
                <div class="mock-body">
                  <div class="mock-sidebar">
                    <div class="mock-logo"></div>
                    <div class="mock-nav-item active"><i></i> داشبورد</div>
                    <div class="mock-nav-item"><i></i> آزمون‌ها</div>
                    <div class="mock-nav-item"><i></i> نتایج</div>
                    <div class="mock-nav-item"><i></i> پایش</div>
                    <div class="mock-nav-item"><i></i> تنظیمات</div>
                  </div>
                  <div class="mock-content">
                    <div class="mock-heading"><strong>سلام، خوش آمدید 👋</strong><span></span></div>
                    <div class="mock-stats">
                      <div class="mock-stat"><i></i><b>۱۲</b><small>آزمون فعال</small></div>
                      <div class="mock-stat"><i></i><b>۳۴۸</b><small>شرکت‌کننده</small></div>
                      <div class="mock-stat"><i></i><b>۹۶٪</b><small>رضایت</small></div>
                    </div>
                    <div class="mock-chart">
                      <div class="mock-bar" style="height: 42%"></div><div class="mock-bar" style="height: 66%"></div>
                      <div class="mock-bar" style="height: 52%"></div><div class="mock-bar" style="height: 82%"></div>
                      <div class="mock-bar" style="height: 70%"></div><div class="mock-bar" style="height: 94%"></div>
                      <div class="mock-bar" style="height: 78%"></div>
                    </div>
                    <div class="mock-list">
                      <div class="mock-list-row"><span class="mock-avatar"></span><i style="width: 42%"></i><i style="width: 18%; margin-inline-start: auto"></i></div>
                      <div class="mock-list-row"><span class="mock-avatar"></span><i style="width: 36%"></i><i style="width: 22%; margin-inline-start: auto"></i></div>
                    </div>
                  </div>
                </div>
              </div>
              <div class="float-card float-one"><span class="float-icon">${icon("camera")}</span><div><strong>پایش زنده دوربین</strong><small>تصویر دوره‌ای + درخواست فوری</small></div></div>
              <div class="float-card float-two"><span class="float-icon">${icon("activity")}</span><div><strong>ریسک قابل‌توضیح</strong><small>اولویت‌بندی بررسی انسانی</small></div></div>
            </div>
          </section>

          <section class="trust-strip" aria-label="مزایای کلیدی">
            <div class="trust-inner">
              <div class="trust-item">${icon("clock")} زمان‌بندی دقیق سمت سرور</div>
              <div class="trust-item">${icon("fingerprint")} احراز هویت امن</div>
              <div class="trust-item">${icon("eye")} پایش شفاف و قابل‌توضیح</div>
              <div class="trust-item">${icon("lock")} داده‌های رمزنگاری‌شده</div>
            </div>
          </section>

          <section class="section" id="features">
            <div class="section-head">
              <span class="eyebrow">هر چیزی که برای یک آزمون خوب لازم است</span>
              <h2>کمتر نگران فناوری، بیشتر تمرکز روی یادگیری</h2>
              <p>از ساخت سوال تا انتشار نتیجه، همه‌چیز در یک محیط یکپارچه، سریع و دسترس‌پذیر.</p>
            </div>
            <div class="feature-grid">
              <article class="feature-card" style="--feature-soft: var(--brand-50); --feature-color: var(--brand-600)">
                <div class="feature-icon">${icon("clipboard")}</div><h3>آزمون منعطف</h3><p>سوال چندگزینه‌ای، درست/نادرست، کوتاه و تشریحی؛ با زمان‌بندی سرور، تصحیح خودکار و تصحیح دستی هدفمند.</p>
              </article>
              <article class="feature-card" style="--feature-soft: var(--teal-50); --feature-color: var(--teal-600)">
                <div class="feature-icon">${icon("activity")}</div><h3>پایش قابل‌توضیح</h3><p>رویدادها به‌صورت شفاف ثبت و با سطح اطمینان نمایش داده می‌شوند؛ بدون قضاوت خودکار و بدون تاثیر روی نمره.</p>
              </article>
              <article class="feature-card" style="--feature-soft: var(--amber-50); --feature-color: var(--amber-600)">
                <div class="feature-icon">${icon("chart")}</div><h3>تصمیم بر پایه داده</h3><p>داشبورد مدرس، گزارش ریسک، تایم‌لاین رویدادها و گزارش شبکه کمک می‌کند بررسی انسانی سریع‌تر و دقیق‌تر باشد.</p>
              </article>
              <article class="feature-card" style="--feature-soft: var(--sky-50); --feature-color: var(--sky-600)">
                <div class="feature-icon">${icon("wifi")}</div><h3>تجربه روان</h3><p>ذخیره خودکار پاسخ‌ها، اتصال مجدد، رابط واکنش‌گرا و پشتیبانی از کیبورد برای تجربه‌ای بدون وقفه.</p>
              </article>
              <article class="feature-card" style="--feature-soft: var(--rose-50); --feature-color: var(--rose-600)">
                <div class="feature-icon">${icon("users")}</div><h3>نقش‌های روشن</h3><p>تجربه جداگانه برای دانشجو، مدرس و مدیر؛ با دسترسی دقیق به آزمون‌ها، نتایج و ابزارهای پایش.</p>
              </article>
              <article class="feature-card" style="--feature-soft: var(--brand-50); --feature-color: var(--brand-700)">
                <div class="feature-icon">${icon("sun")}</div><h3>دسترس‌پذیر و شخصی</h3><p>تم روشن، تاریک و خودکار، تراکم قابل تنظیم، کاهش انیمیشن و طراحی راست‌به‌چپ از همان ابتدا.</p>
              </article>
            </div>
          </section>

          <section class="section" id="roles">
            <div class="role-section">
              <div class="role-copy">
                <span class="eyebrow">برای هر نقش، تجربه‌ای اختصاصی</span>
                <h2>یک پلتفرم، دو تجربه‌ی آرام و حرفه‌ای</h2>
                <p>دانشجو روی آزمون تمرکز می‌کند و مدرس روی کیفیت ارزیابی؛ جزئیات فنی در پس‌زمینه کار می‌کنند.</p>
                <div class="role-list">
                  <div class="role-item"><span class="role-check">${icon("check")}</span><div><strong>برای دانشجو</strong><p>آزمون‌های در دسترس، زمان‌سنج روشن، ذخیره خودکار و نتیجه شفاف.</p></div></div>
                  <div class="role-item"><span class="role-check">${icon("check")}</span><div><strong>برای مدرس</strong><p>ساخت سریع آزمون، پایش زنده، تصحیح دستی و گزارش قابل‌توضیح.</p></div></div>
                  <div class="role-item"><span class="role-check">${icon("check")}</span><div><strong>برای مدیر</strong><p>مدیریت کاربران، نقش‌ها و نظارت بر وضعیت کلی سامانه.</p></div></div>
                </div>
              </div>
              <div class="role-visual" aria-hidden="true">
                <div class="risk-orbit">
                  <div class="risk-center"><strong>۹۲</strong><span>امتیاز اطمینان</span></div>
                  <div class="orbit-chip one">${icon("checkCircle")} پاسخ‌ها ذخیره شد</div>
                  <div class="orbit-chip two">${icon("eye")} پایش فعال</div>
                  <div class="orbit-chip three">${icon("clock")} ۲۴:۱۸ باقی‌مانده</div>
                </div>
              </div>
            </div>
          </section>

          <section class="section" id="proctoring">
            <div class="section-head">
              <span class="eyebrow">${icon("camera")} نظارت کامل، جلوی چشم شما</span>
              <h2>دوربین، رویداد و ریسک — در یک نگاه</h2>
              <p>هر سیگنال با زمان دقیق سرور ثبت می‌شود؛ می‌توانید تصویر لحظه‌ای بگیرید، تایم‌لاین را ببینید و درباره هر رویداد تصمیم ثبت کنید.</p>
            </div>
            <div class="showcase">
              <div class="showcase-main">
                <div class="showcase-head">
                  <div class="row">${badge("زنده", "badge-success badge-live")}<strong style="font-size:12px">پایش آزمون میان‌ترم امنیت نرم‌افزار</strong></div>
                  <span class="showcase-timer">${icon("clock")} ۳۸:۱۲</span>
                </div>
                <div class="showcase-grid">
                  ${[
                    { name: "علی رضایی", risk: "کم", tone: "ok", faces: 1, note: "دوربین فعال" },
                    { name: "مریم کریمی", risk: "متوسط", tone: "warn", faces: 1, note: "۲ تغییر تب" },
                    { name: "رضا محمدی", risk: "زیاد", tone: "bad", faces: 2, note: "۲ چهره در کادر" },
                  ].map((p) => `<div class="showcase-person ${p.tone}">
                    <div class="showcase-cam">${icon("camera")}<span class="showcase-scan"></span><small>${p.faces} چهره</small></div>
                    <div class="showcase-meta"><strong>${p.name}</strong><small>${p.note}</small><span class="showcase-risk">ریسک ${p.risk}</span></div>
                  </div>`).join("")}
                </div>
                <div class="showcase-feed">
                  <div class="showcase-event high">${icon("alert")} تشخیص چند چهره <time>۱۲:۴۱</time></div>
                  <div class="showcase-event medium">${icon("eye")} تغییر تب <time>۱۲:۳۸</time></div>
                  <div class="showcase-event low">${icon("wifi")} قطع اتصال کوتاه <time>۱۲:۳۱</time></div>
                </div>
              </div>
              <aside class="showcase-side">
                <div class="showcase-side-card">
                  <span class="showcase-side-icon">${icon("camera")}</span>
                  <strong>تصویر فوری</strong>
                  <p>با یک کلیک از دستگاه شرکت‌کننده تصویر تازه بگیرید؛ حتی وقتی رویدادی ثبت نشده باشد.</p>
                </div>
                <div class="showcase-side-card">
                  <span class="showcase-side-icon accent">${icon("chart")}</span>
                  <strong>امتیاز ریسک شفاف</strong>
                  <p>وزن هر سیگنال مشخص است و هیچ نمره‌ای به‌صورت خودکار صادر نمی‌شود.</p>
                </div>
                <div class="showcase-side-card">
                  <span class="showcase-side-icon violet">${icon("lock")}</span>
                  <strong>حریم خصوصی محترم</strong>
                  <p>تصاویر فقط برای بررسی انسانی ذخیره و طبق سیاست نگهداری حذف می‌شوند.</p>
                </div>
              </aside>
            </div>
            <div class="steps">
              ${[
                { n: "۱", t: "آزمون بسازید", d: "سوالات، مدت، نمره قبولی و نوع پایش را در یک فرم تعیین کنید." },
                { n: "۲", t: "لینک امن بفرستید", d: "لینک امضاشده با کد دسترسی؛ بدون افشای سوال یا فهرست شرکت‌کنندگان." },
                { n: "۳", t: "زنده پایش کنید", d: "دوربین، رویدادهای مرورگر و ریسک را ببینید و نتیجه را عادلانه منتشر کنید." },
              ].map((step) => `<div class="step"><span class="step-n">${step.n}</span><div><strong>${step.t}</strong><p>${step.d}</p></div></div>`).join("")}
            </div>
          </section>

          <section class="section" id="ethics">
            <div class="ethics-banner">
              <div class="ethics-icon">${icon("shield")}</div>
              <div><h3>پایش باید شفاف باشد، نه تهدیدآمیز</h3><p>سیگنال‌های ریسک فقط برای اولویت‌بندی بررسی انسانی هستند. هیچ نمره، قبولی یا محرومیتی به‌صورت خودکار از امتیاز ریسک تعیین نمی‌شود.</p></div>
              <a class="btn" href="#/register">شروع با اطمینان ${icon("arrowLeft")}</a>
            </div>
          </section>
        </main>

        <footer class="site-footer">
          <div class="footer-inner">
            ${brand()}
            <p>ساخته‌شده برای ارزیابی منصفانه‌تر و تجربه‌ی بهتر آموزش.</p>
            <div class="footer-links"><a href="#/login">ورود</a><a href="#/register">ثبت‌نام</a><a href="#/demo">دمو</a></div>
          </div>
        </footer>
      </div>`;
  }

  function renderAuth(mode) {
    const isLogin = mode === "login";
    app.innerHTML = `
      <main class="auth-page" id="main-content">
        <section class="auth-showcase">
          ${brand()}
          <div class="auth-quote">
            <span class="eyebrow">به آزمون‌گارد خوش آمدید</span>
            <h2>ارزیابی خوب، از یک تجربه‌ی آرام شروع می‌شود.</h2>
            <p>ورود امن، رابط فارسی و دسترس‌پذیر، و همه‌ی ابزارهای لازم برای یک آزمون منصفانه.</p>
          </div>
          <div class="auth-points"><span>${icon("shield")} امنیت در اولینویت</span><span>${icon("sun")} روشن و تاریک</span><span>${icon("users")} مناسب هر نقش</span></div>
        </section>
        <section class="auth-form-side">
          <div class="auth-card">
            <div class="auth-mobile-brand">${brand()}</div>
            <a class="auth-back" href="#/">${icon("arrowRight")} بازگشت به خانه</a>
            <h1>${isLogin ? "خوش برگشتید" : "حساب دانشجویی بسازید"}</h1>
            <p>${isLogin ? "برای ادامه، اطلاعات حساب خود را وارد کنید." : "در چند ثانیه ثبت‌نام کنید و به آزمون‌های در دسترس برسید."}</p>
            <form class="auth-form" data-form="${mode}">
              ${!isLogin ? `<div class="field"><label for="full_name">نام و نام خانوادگی</label><input class="input" id="full_name" name="full_name" autocomplete="name" placeholder="مثلاً سارا احمدی" required /></div>` : ""}
              <div class="field"><label for="email">ایمیل</label><input class="input" id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com" dir="ltr" required /></div>
              <div class="field"><label for="password">رمز عبور</label><input class="input" id="password" name="password" type="password" autocomplete="${isLogin ? "current-password" : "new-password"}" placeholder="حداقل ۱۰ کاراکتر" minlength="10" required /></div>
              ${isLogin ? "" : `<label class="check"><input type="checkbox" required /> قوانین استفاده و اطلاعیه پایش را می‌پذیرم.</label>`}
              <div id="auth-error" class="field-error" role="alert"></div>
              <button class="btn btn-primary btn-lg btn-block auth-submit" type="submit">${isLogin ? "ورود به حساب" : "ساخت حساب"} ${icon("arrowLeft")}</button>
            </form>
            <div class="auth-switch">${isLogin ? `حساب ندارید؟ <a href="#/register">ثبت‌نام کنید</a>` : `قبلاً ثبت‌نام کرده‌اید؟ <a href="#/login">وارد شوید</a>`}</div>
          </div>
        </section>
      </main>`;
  }

  function navItems() {
    if (state.demo || state.user?.role === "instructor" || state.user?.role === "admin") {
      const items = [
        { href: "#/dashboard", icon: "home", label: "داشبورد", key: "dashboard" },
        { href: "#/exams", icon: "book", label: "آزمون‌ها", key: "exams" },
        { href: "#/monitor", icon: "activity", label: "پایش زنده", key: "monitor" },
        { href: "#/calendar", icon: "calendar", label: "تقویم", key: "calendar" },
        { href: "#/stats", icon: "trending", label: "آمار", key: "stats" },
        { href: "#/reports", icon: "chart", label: "گزارش‌ها", key: "reports" },
      ];
      if (state.user?.role === "admin" && !state.demo) items.push({ href: "#/users", icon: "users", label: "کاربران", key: "users" });
      items.push({ href: "#/settings", icon: "settings", label: "تنظیمات", key: "settings" });
      return items;
    }
    return [
      { href: "#/dashboard", icon: "home", label: "داشبورد", key: "dashboard" },
      { href: "#/exams", icon: "book", label: "آزمون‌های من", key: "exams" },
      { href: "#/attempts", icon: "clipboard", label: "تلاش‌های من", key: "attempts" },
      { href: "#/settings", icon: "settings", label: "تنظیمات", key: "settings" },
    ];
  }

  function renderShell(content, active = "dashboard", title = "داشبورد", subtitle = "") {
    const user = state.demo ? { full_name: "سارا احمدی", email: "demo@examguard.ir", role: "instructor" } : state.user;
    const items = navItems();
    return `
      <div class="app-shell">
        <aside class="sidebar" aria-label="منوی اصلی">
          <div class="sidebar-head">${brand()}<button class="icon-btn sidebar-close" data-action="toggle-sidebar" aria-label="بستن منو">${icon("x")}</button></div>
          <nav class="sidebar-nav">
            <div class="nav-section-label">فضای کاری</div>
            ${items.map((item) => `<a class="side-link ${active === item.key ? "active" : ""}" href="${item.href}">${icon(item.icon)}<span>${item.label}</span>${item.key === "exams" && state.demo ? '<span class="badge badge-primary">۳</span>' : ""}</a>`).join("")}
            <div class="nav-section-label" style="margin-top: 22px">راهنما</div>
            <a class="side-link" href="#/">${icon("help")}<span>صفحه اصلی</span></a>
          </nav>
          <div class="sidebar-foot">
            <div class="user-chip">
              <span class="avatar">${esc(initials(user?.full_name))}</span>
              <div class="user-chip-copy"><strong>${esc(user?.full_name || "کاربر")}</strong><small>${esc(roleLabels[user?.role] || "کاربر")}</small></div>
              <button class="icon-btn" data-action="logout" aria-label="خروج از حساب">${icon("logout")}</button>
            </div>
          </div>
        </aside>
        <div class="sidebar-backdrop" data-action="toggle-sidebar"></div>
        <div class="app-main">
          <header class="topbar">
            <div class="topbar-title">
              <button class="icon-btn mobile-menu" data-action="toggle-sidebar" aria-label="باز کردن منو">${icon("menu")}</button>
              <div><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>
            </div>
            <div class="topbar-actions">
              <span class="topbar-date">${icon("calendar")} ${esc(date(new Date(), false))}</span>
              <button class="icon-btn" id="theme-toggle" data-action="theme-toggle" aria-label="تغییر پوسته">${icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon")}</button>
              <a class="icon-btn" href="#/" aria-label="راهنما">${icon("help")}</a>
              <a class="avatar" href="#/settings" aria-label="تنظیمات حساب">${esc(initials(user?.full_name))}</a>
            </div>
          </header>
          <main class="view" id="main-content">${state.demo ? `<div class="demo-banner">${icon("info")} این صفحه پیش‌نمایش است و داده‌های نمایشی نشان می‌دهد.</div>` : ""}${content}</main>
        </div>
      </div>`;
  }

  function loadingShell(active, title, subtitle = "") {
    return renderShell(`<div class="stats-grid">${Array.from({ length: 4 }, () => '<div class="skeleton skeleton-card"></div>').join("")}</div><div class="dashboard-grid"><div class="skeleton skeleton-card" style="height: 360px"></div><div class="skeleton skeleton-card" style="height: 360px"></div></div>`, active, title, subtitle);
  }

  function statCard({ label, value, iconName, color = "primary", trend = "" }) {
    const colors = {
      primary: ["var(--primary-soft)", "var(--primary)"],
      success: ["var(--success-soft)", "var(--success)"],
      warning: ["var(--warning-soft)", "var(--warning)"],
      danger: ["var(--danger-soft)", "var(--danger)"],
      info: ["var(--info-soft)", "var(--info)"],
    };
    const [soft, fg] = colors[color] || colors.primary;
    return `<article class="stat-card"><div class="stat-top"><span class="stat-icon" style="--stat-soft:${soft};--stat-color:${fg}">${icon(iconName)}</span>${trend ? `<span class="stat-trend">${icon("trending")} ${trend}</span>` : ""}</div><div class="stat-body"><strong class="stat-value">${value}</strong><span class="stat-label">${label}</span></div></article>`;
  }

  function examCard(exam, role = "student") {
    const status = examStatus[exam.status] || examStatus.draft;
    const isStudent = role === "student";
    const exhausted = isStudent && Number(exam.attempts_used || 0) >= Number(exam.max_attempts || 1);
    const action = exam.active_attempt
      ? `<a class="btn btn-primary btn-sm" href="#/attempts/${exam.active_attempt}">ادامه آزمون ${icon("arrowLeft")}</a>`
      : exhausted
        ? badge("سقف تلاش‌ها پر شده", "badge-warning")
        : exam.is_open
          ? `<button class="btn btn-primary btn-sm" data-action="start-exam" data-id="${exam.id}" data-title="${esc(exam.title)}" data-requires-code="${exam.requires_code ? "true" : "false"}" data-monitoring="${esc(exam.monitoring_mode || "off")}" data-is-open="${exam.is_open ? "true" : "false"}" data-attempts-used="${exam.attempts_used || 0}" data-max-attempts="${exam.max_attempts || 1}">شروع آزمون ${icon("play")}</button>`
          : badge("بسته", "badge-neutral");
    return `<article class="exam-card card-hover" data-exam-card data-search="${esc((exam.title + " " + (exam.description || "")).toLowerCase())}" data-status="${esc(exam.status)}">
      <div class="exam-card-top"><span class="exam-icon">${icon(exam.monitoring_mode === "off" ? "book" : "shield")}</span>${badge(status.label, status.className)}</div>
      <h3>${esc(exam.title)}</h3>
      <p>${esc(exam.description || "توضیحاتی برای این آزمون ثبت نشده است.")}</p>
      <div class="exam-meta">
        <span>${icon("clock")} ${num(exam.duration_minutes)} دقیقه</span>
        <span>${icon("file")} ${num(exam.question_count ?? 0)} سوال</span>
        <span>${icon("target")} ${num(exam.total_points ?? 0)} نمره</span>
        ${!isStudent ? "" : `<span>${icon("clipboard")} ${num(exam.attempts_used ?? 0)} از ${num(exam.max_attempts)} تلاش</span>`}
        ${isStudent && exam.requires_code ? `<span>${icon("lock")} نیازمند کد دسترسی</span>` : ""}
      </div>
      <div class="exam-card-foot">
        ${exam.monitoring_mode !== "off" ? badge("پایش فعال", "badge-info") : badge("بدون پایش", "badge-neutral")}
        ${isStudent
          ? action
          : `<div class="table-actions"><button class="btn btn-ghost btn-sm" data-action="share-exam" data-id="${exam.id}" data-title="${esc(exam.title)}" data-status="${esc(exam.status)}">${icon("external")} اشتراک</button><a class="btn btn-soft btn-sm" href="#/exams/${exam.id}">مدیریت ${icon("arrowLeft")}</a></div>`}
      </div>
    </article>`;
  }

  async function renderDashboard() {
    if (state.demo) {
      renderDemoDashboard();
      return;
    }
    const role = state.user.role;
    app.innerHTML = loadingShell("dashboard", "داشبورد", "نمای کلی فعالیت‌ها");
    try {
      if (role === "student") {
        const [exams, attempts] = await Promise.all([api("/student/exams/"), api("/student/attempts/")]);
        const active = exams.filter((e) => e.is_open).length;
        const finished = attempts.filter((a) => a.status !== "in_progress");
        const percentages = attempts
          .filter((a) => a.result?.results_available)
          .map((a) => Number(a.result.percent))
          .filter((n) => Number.isFinite(n));
        const average = percentages.length ? percentages.reduce((a, b) => a + b, 0) / percentages.length : 0;
        const content = `
          <div class="page-head"><div><h2>سلام ${esc(state.user.full_name)} 👋</h2><p>امروز یک قدم به هدفت نزدیک‌تر شو.</p></div><a class="btn btn-primary" href="#/exams">${icon("book")} مشاهده آزمون‌ها</a></div>
          <section class="welcome-card"><div><h2>آماده‌ی شروع هستید؟</h2><p>آزمون‌های در دسترس را ببینید و با خیال راحت شروع کنید.</p></div><a class="btn" href="#/exams">${icon("play")} انتخاب آزمون</a></section>
          <section class="stats-grid">
            ${statCard({ label: "آزمون‌های در دسترس", value: num(active), iconName: "book", color: "primary" })}
            ${statCard({ label: "تلاش‌های ثبت‌شده", value: num(finished.length), iconName: "clipboard", color: "success" })}
            ${statCard({ label: "میانگین نتایج", value: `${num(average)}٪`, iconName: "chart", color: "info" })}
            ${statCard({ label: "در حال انجام", value: num(attempts.filter((a) => a.status === "in_progress").length), iconName: "clock", color: "warning" })}
          </section>
          <div class="dashboard-grid">
            <section class="card card-pad">
              <div class="panel-head"><div><h3 class="panel-title">آزمون‌های پیشنهادی</h3><p class="panel-subtitle">آزمون‌هایی که می‌توانید در них شرکت کنید</p></div><a class="btn btn-ghost btn-sm" href="#/exams">همه ${icon("arrowLeft")}</a></div>
              ${exams.length ? `<div class="exam-grid">${exams.slice(0, 4).map((e) => examCard(e, "student")).join("")}</div>` : emptyState("book", "آزمونی در دسترس نیست", "به‌محض انتشار آزمون جدید، اینجا نمایش داده می‌شود.")}
            </section>
            <aside class="dashboard-side">
              <section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">آخرین تلاش‌ها</h3><p class="panel-subtitle">وضعیت آزمون‌های اخیر شما</p></div></div><div class="mini-list">${attempts.slice(0, 5).map((a) => `<a class="mini-item" href="#/attempts/${a.id}"><span class="mini-item-icon">${icon("clipboard")}</span><span class="mini-item-copy"><strong>${esc(a.exam.title)}</strong><small>${esc(date(a.started_at))} · تلاش ${num(a.attempt_number)}</small></span>${statusBadge(a.status)}</a>`).join("") || '<p class="muted">هنوز تلاشی ثبت نشده است.</p>'}</div></section>
              <section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">راهنمای سریع</h3><p class="panel-subtitle">قبل از شروع آزمون</p></div></div><div class="stack-sm"><p class="text-soft">١. اتصال اینترنت خود را بررسی کنید.</p><p class="text-soft">٢. در محیطی آرام و با نور کافی بنشینید.</p><p class="text-soft">٣. پاسخ‌ها به‌صورت خودکار ذخیره می‌شوند.</p></div></section>
            </aside>
          </div>`;
        app.innerHTML = renderShell(content, "dashboard", "داشبورد", "نمای کلی فعالیت‌ها");
      } else {
        const [dashboard, exams] = await Promise.all([api("/instructor/dashboard/"), api("/exams/")]);
        const published = exams.filter((e) => e.status === "published").length;
        const draft = exams.filter((e) => e.status === "draft").length;
        const archived = exams.filter((e) => e.status === "archived").length;
        const max = Math.max(1, published, draft, archived);
        const content = `
          <div class="page-head"><div><h2>سلام ${esc(state.user.full_name)} 👋</h2><p>وضعیت آزمون‌ها و شرکت‌کنندگان در یک نگاه.</p></div><button class="btn btn-primary" data-action="create-exam">${icon("plus")} آزمون جدید</button></div>
          <section class="stats-grid">
            ${statCard({ label: "کل آزمون‌ها", value: num(dashboard.exams.total), iconName: "book", color: "primary" })}
            ${statCard({ label: "آزمون‌های منتشرشده", value: num(dashboard.exams.published), iconName: "checkCircle", color: "success" })}
            ${statCard({ label: "در حال انجام", value: num(dashboard.attempts.in_progress), iconName: "activity", color: "info" })}
            ${statCard({ label: "نیازمند تصحیح", value: num(dashboard.attempts.needs_grading), iconName: "edit", color: "warning" })}
          </section>
          <div class="dashboard-grid dashboard-grid-cal">
            <div id="calendar-holder">${calendarMarkup()}</div>
          </div>
          <div class="dashboard-grid">
            <section class="card card-pad">
              <div class="panel-head"><div><h3 class="panel-title">آزمون‌های اخیر</h3><p class="panel-subtitle">مدیریت و انتشار آزمون‌ها</p></div><a class="btn btn-ghost btn-sm" href="#/exams">همه آزمون‌ها ${icon("arrowLeft")}</a></div>
              ${exams.length ? `<div class="exam-grid">${exams.slice(0, 4).map((e) => examCard(e, "instructor")).join("")}</div>` : emptyState("book", "اولین آزمون را بسازید", "برای شروع، یک آزمون جدید ایجاد و سوالات آن را اضافه کنید.", `<button class="btn btn-primary" data-action="create-exam">${icon("plus")} ساخت آزمون</button>`)}
            </section>
            <aside class="dashboard-side">
              <section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">وضعیت آزمون‌ها</h3><p class="panel-subtitle">توزیع آزمون‌ها بر اساس وضعیت</p></div></div><div class="chart-bars"><div class="chart-col"><b>${num(published)}</b><i class="chart-bar" style="height:${Math.max(8, published / max * 100)}%"></i><span>منتشرشده</span></div><div class="chart-col"><b>${num(draft)}</b><i class="chart-bar" style="height:${Math.max(8, draft / max * 100)}%"></i><span>پیش‌نویس</span></div><div class="chart-col"><b>${num(archived)}</b><i class="chart-bar" style="height:${Math.max(8, archived / max * 100)}%"></i><span>بایگانی</span></div></div></section>
              <section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">دسترسی سریع</h3><p class="panel-subtitle">کارهای پرتکرار</p></div></div><div class="quick-actions"><button class="quick-action" data-action="create-exam">${icon("plus")} آزمون جدید</button><a class="quick-action" href="#/monitor">${icon("activity")} پایش زنده</a><a class="quick-action" href="#/reports">${icon("chart")} گزارش‌ها</a><a class="quick-action" href="#/exams">${icon("book")} مدیریت آزمون‌ها</a></div></section>
            </aside>
          </div>`;
        app.innerHTML = renderShell(content, "dashboard", "داشبورد", "نمای کلی فعالیت‌ها");
        calendarLoad({ silent: true });
      }
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "dashboard", "داشبورد");
    }
  }

  /* ------------------------------------------------------------------ calendar */

  const jalali = () => window.Jalali || null;

  function jalaliDate(value, style = "long") {
    const J = jalali();
    if (J && value) return J.format(value, style);
    return date(value, false);
  }

  function calendarState() {
    if (!state.calendar) {
      const J = jalali();
      const now = J ? J.today() : null;
      state.calendar = {
        jy: now?.jy || 1404,
        jm: now?.jm || 1,
        selected: now ? J.toISO(now.jy, now.jm, now.jd) : null,
        events: [],
        agenda: null,
        loading: false,
        error: "",
      };
    }
    return state.calendar;
  }

  async function calendarLoad({ silent = false } = {}) {
    const J = jalali();
    const cal = calendarState();
    if (!J) return;
    const range = J.monthRange(cal.jy, cal.jm);
    if (!silent) cal.loading = true;
    try {
      const data = await api(`/instructor/calendar/?start=${range.first}&end=${range.last}&day=${cal.selected || ""}`);
      cal.events = data.events || [];
      cal.agenda = data.agenda || null;
      cal.error = "";
    } catch (error) {
      cal.error = error.message || "دریافت تقویم انجام نشد.";
    } finally {
      cal.loading = false;
    }
    paintCalendar();
  }

  function eventsByDay() {
    const map = new Map();
    const J = jalali();
    if (!J) return map;
    for (const event of calendarState().events) {
      for (const key of [event.start_day, event.end_day]) {
        if (!key) continue;
        if (!map.has(key)) map.set(key, []);
        if (!map.get(key).some((e) => e.id === event.id)) map.get(key).push(event);
      }
    }
    return map;
  }

  function calendarMarkup() {
    const J = jalali();
    const cal = calendarState();
    if (!J) return emptyState("calendar", "تقویم در دسترس نیست", "مرورگر شما تقویم شمسی را پشتیبانی نمی‌کند.");
    const weeks = J.monthGrid(cal.jy, cal.jm);
    const todayISO = J.toISO(...Object.values(J.today()).slice(0, 3));
    const map = eventsByDay();
    const monthEvents = cal.events.filter((e) => e.state === "live" || e.state === "scheduled").length;
    const loading = cal.loading ? '<span class="calendar-loading">در حال بارگذاری…</span>' : "";
    return `<section class="card card-pad calendar-card" id="calendar-card">
      <div class="calendar-head">
        <div>
          <h3 class="panel-title">${icon("calendar")} تقویم آزمون‌ها</h3>
          <p class="panel-subtitle">${num(cal.events.length)} رخداد در ${J.months[cal.jm - 1]} · ${num(monthEvents)} آزمون پیش‌رو یا در حال اجرا ${loading}</p>
        </div>
        <div class="calendar-nav">
          <button class="icon-btn" data-action="cal-prev" aria-label="ماه قبل">${icon("chevronRight")}</button>
          <button class="calendar-title" data-action="cal-today" title="برو به امروز"><strong>${J.months[cal.jm - 1]}</strong><span>${J.faDigits(cal.jy)}</span></button>
          <button class="icon-btn" data-action="cal-next" aria-label="ماه بعد">${icon("chevronLeft")}</button>
        </div>
      </div>
      ${cal.error ? `<p class="calendar-error">${esc(cal.error)}</p>` : ""}
      <div class="calendar-weekdays">${J.weekdaysShort.map((d, i) => `<span class="${i === 6 ? "is-holiday" : ""}">${d}</span>`).join("")}</div>
      <div class="calendar-grid">
        ${weeks.map((week) => week.map((cell) => {
          if (!cell) return '<span class="calendar-day is-empty"></span>';
          const iso = J.toISO(cell.jy, cell.jm, cell.jd);
          const dayEvents = map.get(iso) || [];
          const live = dayEvents.some((e) => e.state === "live");
          const scheduled = dayEvents.some((e) => e.state === "scheduled");
          const classes = [
            "calendar-day",
            cell.weekday === 6 ? "is-holiday" : "",
            iso === todayISO ? "is-today" : "",
            iso === cal.selected ? "is-selected" : "",
            dayEvents.length ? "has-events" : "",
            live ? "is-live" : scheduled ? "is-scheduled" : "",
          ].filter(Boolean).join(" ");
          return `<button class="${classes}" data-action="cal-select" data-day="${iso}" aria-label="${J.format(iso, "weekday")}" ${iso === cal.selected ? 'aria-current="date"' : ""}>
            <span class="calendar-day-num">${J.faDigits(cell.jd)}</span>
            ${dayEvents.length ? `<span class="calendar-dots">${dayEvents.slice(0, 3).map((e) => `<i class="dot-${e.state}"></i>`).join("")}</span>` : ""}
          </button>`;
        }).join("")).join("")}
      </div>
      <div class="calendar-legend">
        <span><i class="dot-live"></i> در حال اجرا</span>
        <span><i class="dot-scheduled"></i> زمان‌بندی‌شده</span>
        <span><i class="dot-finished"></i> برگزارشده</span>
        <span><i class="dot-open"></i> منتشرشده / آزاد</span>
      </div>
      ${renderAgenda()}
    </section>`;
  }

  function renderAgenda() {
    const J = jalali();
    const cal = calendarState();
    if (!J || !cal.selected) return "";
    const agenda = cal.agenda && cal.agenda.day === cal.selected ? cal.agenda : null;
    const items = agenda?.items || [];
    const dayEvents = (eventsByDay().get(cal.selected) || []);
    const list = items.length
      ? items.map((item) => `<li><time>${esc(new Date(item.at).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }))}</time><span class="agenda-label">${esc(item.label)}</span><a href="#/exams/${item.id}" class="agenda-title">${esc(item.title)}</a>${statusBadge(item.status)}</li>`).join("")
      : "";
    const fallback = !items.length && dayEvents.length
      ? dayEvents.map((e) => `<li><span class="agenda-label">${e.state === "live" ? "در حال اجرا" : e.state === "scheduled" ? "زمان‌بندی‌شده" : "برگزارشده"}</span><a href="#/exams/${e.id}" class="agenda-title">${esc(e.title)}</a>${statusBadge(e.status)}</li>`).join("")
      : "";
    return `<div class="calendar-agenda">
      <div class="calendar-agenda-head"><strong>${J.format(cal.selected, "weekday")}</strong>${agenda?.attempts_started ? `<span class="muted">${num(agenda.attempts_started)} شروع آزمون در این روز</span>` : ""}</div>
      ${items.length || fallback ? `<ul>${list || fallback}</ul>` : `<p class="muted calendar-empty">در این روز آزمونی شروع یا تمام نمی‌شود. با انتخاب یک آزمون می‌توانید زمان آن را تنظیم کنید.</p>`}
    </div>`;
  }

  function paintCalendar() {
    const holder = document.getElementById("calendar-holder");
    if (!holder) return;
    holder.innerHTML = calendarMarkup();
  }

  async function calendarShift(delta) {
    const J = jalali();
    const cal = calendarState();
    const next = J.addMonths(cal.jy, cal.jm, delta);
    cal.jy = next.jy;
    cal.jm = next.jm;
    paintCalendar();
    await calendarLoad({ silent: true });
  }

  async function calendarSelect(iso) {
    const cal = calendarState();
    cal.selected = iso;
    paintCalendar();
    await calendarLoad({ silent: true });
  }

  async function calendarToday() {
    const J = jalali();
    const now = J.today();
    const cal = calendarState();
    cal.jy = now.jy;
    cal.jm = now.jm;
    cal.selected = J.toISO(now.jy, now.jm, now.jd);
    paintCalendar();
    await calendarLoad({ silent: true });
  }

  function calendarPage() {
    const cal = calendarState();
    if (!state.calendar || cal.events.length === 0) {
      const J = jalali();
      const now = J ? J.today() : null;
      if (J) {
        state.calendar = {
          jy: state.calendar?.jy || now.jy,
          jm: state.calendar?.jm || now.jm,
          selected: state.calendar?.selected || J.toISO(now.jy, now.jm, now.jd),
          events: state.calendar?.events || [],
          agenda: state.calendar?.agenda || null,
          loading: true,
          error: "",
        };
      }
    }
    return `<div id="calendar-holder">${calendarMarkup()}</div>`;
  }

  /* ------------------------------------------------------------------ statistics */

  async function renderStatistics() {
    if (state.demo) {
      renderDemoDashboard();
      return;
    }
    const days = state.statsDays || 30;
    app.innerHTML = loadingShell("stats", "آمار");
    try {
      const data = await api(`/instructor/statistics/?days=${days}`);
      const st = data.stats || {};
      const attempts = st.attempts || {};
      const monitoring = st.monitoring || {};
      const participants = st.participants || {};
      const trendPoints = data.trend?.points || [];
      const trendMax = Math.max(1, data.trend?.max || 1);
      const monthly = data.monthly || [];
      const monthMax = Math.max(1, ...monthly.map((m) => m.total || 0));
      const J = jalali();
      const pct = (value) => (value === null || value === undefined ? "—" : `${num(value)}٪`);

      // Sparkline path (no library): 14–30 daily buckets scaled into a 100×36 box.
      const spark = trendPoints.length
        ? trendPoints.map((point, index) => {
            const x = trendPoints.length === 1 ? 50 : (index / (trendPoints.length - 1)) * 100;
            const y = 36 - (point.count / trendMax) * 32;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          }).join(" ")
        : "";

      const content = `<div class="page-head"><div><h2>آمار و تحلیل</h2><p>نمای عددی از آزمون‌ها، شرکت‌کنندگان و پایش — بازهٔ ${num(days)} روز اخیر.</p></div>
          <div class="segmented" role="group" aria-label="بازهٔ زمانی">
            ${[7, 30, 90].map((d) => `<button class="segmented-btn ${d === days ? "active" : ""}" data-action="stats-range" data-days="${d}">${num(d)} روز</button>`).join("")}
          </div>
        </div>
        <section class="stats-grid">
          ${statCard({ label: "کل آزمون‌ها", value: num(st.exams?.total || 0), iconName: "book", color: "primary", trend: st.exams?.upcoming ? `${num(st.exams.upcoming)} پیش‌رو` : "" })}
          ${statCard({ label: "شرکت‌کنندگان یکتا", value: num(participants.unique || 0), iconName: "users", color: "info", trend: participants.new_in_window ? `${num(participants.new_in_window)} تازه` : "" })}
          ${statCard({ label: "تلاش‌های ثبت‌شده", value: num(attempts.finished || 0), iconName: "clipboard", color: "success" })}
          ${statCard({ label: "میانگین درصد نمره", value: pct(attempts.average_percent), iconName: "chart", color: "warning" })}
        </section>
        <div class="stats-layout">
          <section class="card card-pad stat-chart-card">
            <div class="panel-head"><div><h3 class="panel-title">روند شروع آزمون‌ها</h3><p class="panel-subtitle">${num(data.trend?.total || 0)} شروع در این بازه · اوج روزانه ${num(trendMax)}</p></div>${badge(J ? `${J.months[J.today().jm - 1]} ${J.faDigits(J.today().jy)}` : "", "badge-info")}</div>
            ${trendPoints.length ? `<div class="spark-wrap">
              <svg class="spark" viewBox="0 0 100 36" preserveAspectRatio="none" role="img" aria-label="نمودار شروع آزمون‌ها">
                <defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--primary)" stop-opacity="0.45"/><stop offset="100%" stop-color="var(--primary)" stop-opacity="0"/></linearGradient></defs>
                <polyline points="0,36 ${spark} 100,36" fill="url(#sparkFill)" stroke="none"/>
                <polyline points="${spark}" fill="none" stroke="var(--primary)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <div class="spark-axis">${trendPoints.filter((_, i) => i % Math.ceil(trendPoints.length / 6) === 0).map((point) => `<span>${J ? J.format(point.date, "day") : point.date}</span>`).join("")}</div>
            </div>` : `<p class="muted">در این بازه آزمونی شروع نشده است.</p>`}
          </section>
          <section class="card card-pad">
            <div class="panel-head"><div><h3 class="panel-title">نتیجه و کیفیت</h3><p class="panel-subtitle">از تلاش‌های ثبت‌شده</p></div></div>
            <div class="gauge-list">
              ${gaugeRow("نرخ قبولی", attempts.pass_rate, "var(--success)")}
              ${gaugeRow("میانگین نمره", attempts.average_percent, "var(--primary)")}
              ${gaugeRow("نیازمند تصحیح", attempts.finished ? Math.round((attempts.needs_grading / Math.max(1, attempts.finished)) * 100) : null, "var(--warning)")}
            </div>
          </section>
          <section class="card card-pad">
            <div class="panel-head"><div><h3 class="panel-title">پایش و سلامت آزمون</h3><p class="panel-subtitle">سیگنال‌های ثبت‌شدهٔ دستگاه دانشجو</p></div><a class="btn btn-ghost btn-sm" href="#/reports">گزارش‌ها ${icon("arrowLeft")}</a></div>
            <div class="mini-stats">
              ${miniStat("activity", "رویدادها", monitoring.events, "info")}
              ${miniStat("alert", "رویداد مهم", monitoring.high_severity_events, "danger")}
              ${miniStat("camera", "تصاویر دوربین", monitoring.snapshots, "primary")}
              ${miniStat("user", "خروج از کادر", monitoring.presence_pauses, "warning")}
            </div>
          </section>
          <section class="card card-pad">
            <div class="panel-head"><div><h3 class="panel-title">شش ماه گذشته</h3><p class="panel-subtitle">تعداد تلاش‌ها و میانگین نمره در هر ماه</p></div></div>
            <div class="month-bars">
              ${monthly.map((m) => `<div class="month-col">
                <span class="month-value">${num(m.total)}</span>
                <i class="month-bar" style="height:${Math.max(6, (m.total / monthMax) * 100)}%"></i>
                <span class="month-label">${J ? J.format(m.month + "-01", "month") : m.month}</span>
                <small class="month-avg">${m.average_percent === null ? "—" : `${num(m.average_percent)}٪`}</small>
              </div>`).join("")}
            </div>
          </section>
        </div>`;
      app.innerHTML = renderShell(content, "stats", "آمار");
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "stats", "آمار");
    }
  }

  function gaugeRow(label, percent, color) {
    const value = percent === null || percent === undefined ? null : Math.max(0, Math.min(100, Number(percent)));
    return `<div class="gauge-row"><div class="gauge-head"><span>${label}</span><strong>${value === null ? "—" : `${num(Math.round(value))}٪`}</strong></div><div class="gauge-track"><i style="width:${value ?? 0}%;background:${color}"></i></div></div>`;
  }

  function miniStat(iconName, label, value, color) {
    return `<div class="mini-stat mini-stat-${color}"><span class="mini-stat-icon">${icon(iconName)}</span><div><strong>${num(value || 0)}</strong><small>${label}</small></div></div>`;
  }

  async function renderCalendarPage() {
    if (state.demo) {
      renderDemoDashboard();
      return;
    }
    app.innerHTML = loadingShell("calendar", "تقویم");
    try {
      await calendarLoad();
      const content = `<div class="page-head"><div><h2>تقویم آزمون‌ها</h2><p>همهٔ آزمون‌ها روی تقویم شمسی؛ روز را انتخاب کنید تا برنامهٔ همان روز را ببینید.</p></div><button class="btn btn-primary" data-action="create-exam">${icon("plus")} آزمون جدید</button></div>
        ${calendarPage()}`;
      app.innerHTML = renderShell(content, "calendar", "تقویم");
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "calendar", "تقویم");
    }
  }

  function emptyState(iconName, title, text, action = "") {
    return `<div class="empty-state"><div><div class="empty-icon">${icon(iconName)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div></div>`;
  }

  function errorState(error) {
    return `<div class="empty-state"><div><div class="empty-icon">${icon("alert")}</div><h3>دریافت اطلاعات انجام نشد</h3><p>${esc(error.message || "لطفاً دوباره تلاش کنید.")}</p><button class="btn btn-primary" data-action="reload">تلاش دوباره</button></div></div>`;
  }

  async function renderExams() {
    if (state.demo) {
      renderDemoExams();
      return;
    }
    const role = state.user.role;
    const isStudent = role === "student";
    app.innerHTML = loadingShell("exams", isStudent ? "آزمون‌های من" : "مدیریت آزمون‌ها");
    try {
      const exams = await api(isStudent ? "/student/exams/" : "/exams/");
      state.exams = exams;
      const content = `
        <div class="page-head"><div><h2>${isStudent ? "آزمون‌های من" : "مدیریت آزمون‌ها"}</h2><p>${isStudent ? "آزمون مورد نظر خود را انتخاب و شروع کنید." : "آزمون بسازید، سوال اضافه کنید و نتایج را منتشر کنید."}</p></div>${isStudent ? "" : '<button class="btn btn-primary" data-action="create-exam">' + icon("plus") + " آزمون جدید</button>"}</div>
        <div class="filter-bar">
          <div class="filter-tabs" role="tablist" aria-label="فیلتر وضعیت">
            <button class="filter-tab active" data-action="filter-exams" data-filter="all">همه</button>
            ${isStudent ? "" : '<button class="filter-tab" data-action="filter-exams" data-filter="draft">پیش‌نویس</button><button class="filter-tab" data-action="filter-exams" data-filter="published">منتشرشده</button><button class="filter-tab" data-action="filter-exams" data-filter="archived">بایگانی</button>'}
          </div>
          <label class="search-box">${icon("search")}<input class="input" type="search" placeholder="جستجوی آزمون..." data-input="exam-search" aria-label="جستجوی آزمون" /></label>
        </div>
        <div id="exam-grid" class="exam-grid">${exams.map((e) => examCard(e, isStudent ? "student" : "instructor")).join("")}</div>
        <div id="exam-empty" ${exams.length ? "hidden" : ""}>${emptyState("book", "آزمونی پیدا نشد", "با تغییر فیلترها جستجو کنید یا یک آزمون جدید بسازید.")}</div>`;
      app.innerHTML = renderShell(content, "exams", isStudent ? "آزمون‌های من" : "مدیریت آزمون‌ها");
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "exams", "آزمون‌ها");
    }
  }

  function filterExamCards() {
    const query = (document.querySelector('[data-input="exam-search"]')?.value || "").trim().toLowerCase();
    const active = document.querySelector(".filter-tab.active")?.dataset.filter || "all";
    let visible = 0;
    document.querySelectorAll("[data-exam-card]").forEach((card) => {
      const matchQuery = !query || card.dataset.search.includes(query);
      const matchStatus = active === "all" || card.dataset.status === active;
      const show = matchQuery && matchStatus;
      card.hidden = !show;
      if (show) visible += 1;
    });
    const empty = document.getElementById("exam-empty");
    if (empty) empty.hidden = visible > 0;
  }

  async function renderJoin(token) {
    app.innerHTML = `<div class="join-page"><header class="join-header">${brand()}<a class="btn btn-ghost" href="#/">${icon("arrowRight")} صفحه اصلی</a></header><main class="join-loading"><span class="spinner"></span><p>در حال بررسی لینک آزمون...</p></main></div>`;
    try {
      const exam = await api(`/shared-exams/${encodeURIComponent(token)}/`, { auth: false });
      if (!state.user) state.returnTo = location.hash || `#/join/${token}`;
      const isStudent = state.user?.role === "student";
      if (isStudent) {
        try {
          const attempts = await api("/student/attempts/");
          const related = attempts.filter((item) => item.exam?.id === exam.id);
          exam.attempts_used = related.length;
          exam.active_attempt = related.find((item) => item.status === "in_progress")?.id || null;
        } catch (_) { /* the start endpoint remains the authority */ }
      }
      state.exams = [exam];
      const exhausted = Number(exam.attempts_used || 0) >= Number(exam.max_attempts || 1);
      const action = !state.user
        ? `<div class="join-actions"><a class="btn btn-primary btn-lg" href="#/login">${icon("login")} ورود و شرکت در آزمون</a><a class="btn btn-lg" href="#/register">ساخت حساب دانشجویی</a></div>`
        : !isStudent
          ? `<div class="inline-alert warning">${icon("alert")} این لینک مخصوص ورود با حساب دانشجویی است.</div>`
          : exam.active_attempt
            ? `<a class="btn btn-primary btn-lg" href="#/attempts/${exam.active_attempt}">${icon("arrowLeft")} ادامه آزمون</a>`
            : exhausted
              ? `<button class="btn btn-primary btn-lg" disabled>${icon("lock")} سقف تلاش‌ها پر شده است</button>`
              : `<button class="btn btn-primary btn-lg" data-action="start-exam" data-id="${exam.id}" data-title="${esc(exam.title)}" data-requires-code="${exam.requires_code ? "true" : "false"}" data-monitoring="${esc(exam.monitoring_mode || "off")}" data-is-open="${exam.is_open ? "true" : "false"}" data-attempts-used="${exam.attempts_used || 0}" data-max-attempts="${exam.max_attempts || 1}" ${exam.is_open ? "" : "disabled"}>${icon("play")} شروع آزمون</button>`;
      app.innerHTML = `<div class="join-page">
        <header class="join-header">${brand()}<a class="btn btn-ghost" href="#/">${icon("arrowRight")} صفحه اصلی</a></header>
        <main class="join-stage">
          <div class="join-orb join-orb-one"></div><div class="join-orb join-orb-two"></div>
          <section class="join-card glass-card">
            <div class="join-card-glow"></div>
            <div class="join-icon">${icon("shield")}</div>
            <div class="row wrap" style="justify-content:center;margin-bottom:14px">${badge("دعوت‌نامه آزمون", "badge-info")}${exam.requires_code ? badge("نیازمند کد دسترسی", "badge-warning") : badge("دسترسی آزاد", "badge-success")}</div>
            <h1>${esc(exam.title)}</h1>
            <p class="join-description">${esc(exam.description || "برای شرکت در این آزمون، وارد حساب دانشجویی خود شوید.")}</p>
            <div class="join-facts">
              <div><span>${icon("clock")}</span><strong>${num(exam.duration_minutes)} دقیقه</strong><small>مدت آزمون</small></div>
              <div><span>${icon("clipboard")}</span><strong>${num(exam.max_attempts)} تلاش</strong><small>حداکثر مجاز</small></div>
              <div><span>${icon("shield")}</span><strong>${esc(monitoringLabels[exam.monitoring_mode] || exam.monitoring_mode)}</strong><small>نوع پایش</small></div>
            </div>
            <div class="join-window">${icon("calendar")}<span>${exam.starts_at || exam.ends_at ? `${esc(date(exam.starts_at))} تا ${esc(date(exam.ends_at))}` : "بدون محدودیت زمانی"}</span></div>
            ${!exam.is_open ? `<div class="inline-alert warning">${icon("clock")} آزمون در حال حاضر باز نیست؛ لطفاً در زمان تعیین‌شده مراجعه کنید.</div>` : ""}
            <div class="join-action-wrap">${action}</div>
            <p class="join-security">${icon("lock")} لینک امضاشده است؛ کد دسترسی و اطلاعات شرکت‌کنندگان در آن قرار نمی‌گیرد.</p>
          </section>
        </main>
      </div>`;
    } catch (error) {
      app.innerHTML = `<div class="join-page"><header class="join-header">${brand()}<a class="btn btn-ghost" href="#/">${icon("arrowRight")} صفحه اصلی</a></header><main class="join-stage"><section class="join-card glass-card"><div class="join-icon danger">${icon("alert")}</div><h1>لینک معتبر نیست</h1><p class="join-description">${esc(error.message || "این لینک منقضی شده یا آزمون دیگر در دسترس نیست.")}</p><a class="btn btn-primary btn-lg" href="#/">بازگشت به صفحه اصلی</a></section></main></div>`;
    }
  }

  async function renderExamDetail(id) {
    if (state.demo) {
      renderDemoExamDetail(id);
      return;
    }
    if (state.user.role === "student") {
      app.innerHTML = loadingShell("exams", "جزئیات آزمون");
      try {
        const exams = await api("/student/exams/");
        const exam = exams.find((e) => e.id === id);
        if (!exam) throw new Error("آزمون یافت نشد یا دیگر در دسترس نیست.");
        state.exams = exams;
        const exhausted = Number(exam.attempts_used || 0) >= Number(exam.max_attempts || 1);
        const startAction = exam.active_attempt
          ? `<a class="btn btn-primary btn-lg" href="#/attempts/${exam.active_attempt}">${icon("arrowLeft")} ادامه آزمون</a>`
          : exhausted
            ? `<button class="btn btn-primary btn-lg" disabled>${icon("lock")} سقف تلاش‌ها پر شده</button>`
            : `<button class="btn btn-primary btn-lg" data-action="start-exam" data-id="${exam.id}" data-title="${esc(exam.title)}" data-requires-code="${exam.requires_code ? "true" : "false"}" data-monitoring="${esc(exam.monitoring_mode || "off")}" data-is-open="${exam.is_open ? "true" : "false"}" data-attempts-used="${exam.attempts_used || 0}" data-max-attempts="${exam.max_attempts || 1}" ${exam.is_open ? "" : "disabled"}>${icon("play")} شروع آزمون</button>`;
        const content = `<div class="page-head"><div><h2>${esc(exam.title)}</h2><p>${esc(exam.description || "آزمون آنلاین")}</p></div><a class="btn" href="#/exams">${icon("arrowRight")} بازگشت</a></div><section class="card card-pad stack-lg"><div class="row wrap">${statusBadge(exam.status)}${badge(`${num(exam.duration_minutes)} دقیقه`, "badge-info")}${badge(`${num(exam.question_count ?? 0)} سوال`, "badge-neutral")}${exam.requires_code ? badge("نیازمند کد دسترسی", "badge-warning") : badge("دسترسی آزاد", "badge-success")}</div><p class="text-soft">${esc(exam.description || "برای این آزمون توضیحی ثبت نشده است.")}</p><div class="exam-access-grid"><div class="exam-access-item">${icon("clock")}<span><strong>مدت آزمون</strong><small>${num(exam.duration_minutes)} دقیقه</small></span></div><div class="exam-access-item">${icon("clipboard")}<span><strong>تلاش‌های شما</strong><small>${num(exam.attempts_used || 0)} از ${num(exam.max_attempts)}</small></span></div><div class="exam-access-item">${icon("shield")}<span><strong>نوع پایش</strong><small>${esc(monitoringLabels[exam.monitoring_mode] || exam.monitoring_mode)}</small></span></div></div><div>${startAction}</div></section>`;
        app.innerHTML = renderShell(content, "exams", "جزئیات آزمون");
      } catch (error) {
        app.innerHTML = renderShell(errorState(error), "exams", "جزئیات آزمون");
      }
      return;
    }

    app.innerHTML = loadingShell("exams", "مدیریت آزمون");
    try {
      const [exam, questions, attempts] = await Promise.all([
        api(`/exams/${id}/`),
        api(`/exams/${id}/questions/`),
        api(`/exams/${id}/attempts/`),
      ]);
      const status = examStatus[exam.status] || examStatus.draft;
      const content = `
        <div class="page-head"><div><div class="row" style="margin-bottom:8px">${badge(status.label, status.className)}${exam.monitoring_mode !== "off" ? badge("پایش فعال", "badge-info") : ""}</div><h2>${esc(exam.title)}</h2><p>${esc(exam.description || "مدیریت سوالات، شرکت‌کنندگان و نتایج آزمون")}</p></div><div class="page-actions"><a class="btn" href="#/exams">${icon("arrowRight")} بازگشت</a>${exam.status === "published" ? `<button class="btn btn-soft" data-action="share-exam" data-id="${exam.id}" data-title="${esc(exam.title)}" data-status="${exam.status}">${icon("external")} اشتراک‌گذاری</button>` : ""}${exam.status === "draft" ? `<button class="btn btn-primary" data-action="publish-exam" data-id="${exam.id}">${icon("check")} انتشار آزمون</button>` : ""}${exam.status !== "archived" ? `<a class="btn btn-soft" href="#/monitor/${exam.id}">${icon("activity")} پایش زنده</a>` : ""}</div></div>
        <div class="stats-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          ${statCard({ label: "سوالات", value: num(questions.length), iconName: "file", color: "primary" })}
          ${statCard({ label: "شرکت‌کنندگان", value: num(attempts.length), iconName: "users", color: "info" })}
          ${statCard({ label: "در حال انجام", value: num(attempts.filter((a) => a.status === "in_progress").length), iconName: "clock", color: "warning" })}
          ${statCard({ label: "نیازمند تصحیح", value: num(attempts.filter((a) => a.needs_grading).length), iconName: "edit", color: "danger" })}
        </div>
        <div class="tabs" role="tablist"><button class="tab active" data-action="exam-tab" data-tab="questions">سوالات</button><button class="tab" data-action="exam-tab" data-tab="attempts">شرکت‌کنندگان</button><button class="tab" data-action="exam-tab" data-tab="info">اطلاعات آزمون</button></div>
        <section data-tab-panel="questions" class="stack">
          <div class="row-between"><div><h3 class="panel-title">سوالات آزمون</h3><p class="panel-subtitle">سوالات را اضافه و مدیریت کنید.</p></div>${attempts.length ? "" : `<button class="btn btn-primary btn-sm" data-action="add-question" data-id="${exam.id}">${icon("plus")} افزودن سوال</button>`}</div>
          ${questions.length ? questions.map((q, index) => `<article class="card card-pad"><div class="row-between"><div class="row"><span class="exam-icon">${icon("file")}</span><div><h3 style="font-size:14px">${num(index + 1)}. ${esc(q.text)}</h3><p class="panel-subtitle">${esc(questionTypeLabels[q.type] || q.type)} · ${num(q.points)} نمره</p></div></div>${badge(q.type === "descriptive" ? "تصحیح دستی" : "تصحیح خودکار", q.type === "descriptive" ? "badge-warning" : "badge-success")}</div>${q.choices?.length ? `<div class="stack-sm" style="margin-top:16px">${q.choices.map((c) => `<div class="row"><span class="choice-marker">${c.is_correct ? icon("check") : ""}</span><span class="text-soft">${esc(c.text)}</span></div>`).join("")}</div>` : ""}</article>`).join("") : emptyState("file", "سوالی اضافه نشده", "برای انتشار آزمون، حداقل یک سوال اضافه کنید.", attempts.length ? "" : `<button class="btn btn-primary" data-action="add-question" data-id="${exam.id}">${icon("plus")} افزودن سوال</button>`)}
        </section>
        <section data-tab-panel="attempts" hidden>
          ${attempts.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>دانشجو</th><th>تلاش</th><th>وضعیت</th><th>شروع</th><th>نمره</th><th>عملیات</th></tr></thead><tbody>${attempts.map((a) => `<tr><td><strong>${esc(a.student_name)}</strong><br><span class="muted">${esc(a.student_email)}</span></td><td>${num(a.attempt_number)}</td><td>${statusBadge(a.status)}</td><td>${esc(date(a.started_at))}</td><td>${a.score ?? "—"}</td><td><div class="table-actions"><a class="btn btn-ghost btn-sm" href="#/report/${a.id}">گزارش</a><a class="btn btn-soft btn-sm" href="#/attempts/${a.id}">مشاهده</a></div></td></tr>`).join("")}</tbody></table></div>` : emptyState("users", "شرکت‌کننده‌ای وجود ندارد", "پس از شروع اولین دانشجو، اطلاعات اینجا نمایش داده می‌شود.")}
        </section>
        <section data-tab-panel="info" hidden class="settings-grid">
          <div class="card card-pad stack"><h3 class="panel-title">اطلاعات آزمون</h3><div class="setting-row"><div><strong>مدت زمان</strong><p>${num(exam.duration_minutes)} دقیقه</p></div>${icon("clock")}</div><div class="setting-row"><div><strong>حداکثر تلاش</strong><p>${num(exam.max_attempts)} تلاش</p></div>${icon("clipboard")}</div><div class="setting-row"><div><strong>نمره قبولی</strong><p>${num(exam.passing_score)} درصد</p></div>${icon("target")}</div><div class="setting-row"><div><strong>نوع پایش</strong><p>${esc(monitoringLabels[exam.monitoring_mode] || exam.monitoring_mode)}</p></div>${icon("shield")}</div><div class="setting-row"><div><strong>کد دسترسی</strong><p>${exam.access_code ? `<span class="dir-ltr code-value">${esc(exam.access_code)}</span>` : "بدون کد؛ دسترسی آزاد"}</p></div>${icon(exam.access_code ? "lock" : "unlock")}</div><div class="setting-row"><div><strong>شروع و پایان</strong><p>${esc(date(exam.starts_at))} تا ${esc(date(exam.ends_at))}</p></div>${icon("calendar")}</div></div>
          <div class="card card-pad stack"><h3 class="panel-title">اقدامات</h3><p class="text-soft">انتشار نتایج پس از تکمیل تصحیح، نمره‌ها را برای دانشجویان قابل مشاهده می‌کند.</p>${exam.status === "published" ? `<button class="btn btn-primary" data-action="share-exam" data-id="${exam.id}" data-title="${esc(exam.title)}" data-status="${exam.status}">${icon("external")} ساخت لینک اشتراک</button><button class="btn" data-action="rotate-access-code" data-id="${exam.id}">${icon("refresh")} تولید کد دسترسی جدید</button>` : ""}${exam.status !== "draft" ? `<button class="btn btn-primary" data-action="publish-results" data-id="${exam.id}">${icon("award")} انتشار نتایج</button>` : ""}${exam.status !== "archived" ? `<button class="btn btn-danger" data-action="archive-exam" data-id="${exam.id}">${icon("layers")} بایگانی آزمون</button>` : ""}<a class="btn" href="#/exams/${exam.id}/network-report/">${icon("globe")} گزارش شبکه</a></div>
        </section>`;
      app.innerHTML = renderShell(content, "exams", exam.title, "مدیریت آزمون");
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "exams", "مدیریت آزمون");
    }
  }

  function examFromElement(el) {
    const cached = state.exams.find((exam) => exam.id === el.dataset.id);
    if (cached) return cached;
    return {
      id: el.dataset.id,
      title: el.dataset.title || "آزمون",
      status: el.dataset.status || "published",
      requires_code: el.dataset.requiresCode === "true",
      monitoring_mode: el.dataset.monitoring || "off",
      is_open: el.dataset.isOpen === "true",
      attempts_used: Number(el.dataset.attemptsUsed || 0),
      max_attempts: Number(el.dataset.maxAttempts || 1),
    };
  }

  async function requestStartExam(el) {
    if (state.demo) return toast("در نسخه نمایشی، شروع آزمون غیرفعال است.", "warning");
    const exam = examFromElement(el);
    if (!exam.is_open) return toast("آزمون در حال حاضر باز نیست.", "warning");
    if (Number(exam.attempts_used || 0) >= Number(exam.max_attempts || 1)) {
      return toast("سقف تعداد تلاش‌های این آزمون پر شده است.", "warning");
    }
    if (exam.requires_code || exam.monitoring_mode !== "off") return openStartExamModal(exam);
    el.disabled = true;
    try {
      await startExamRequest(exam.id, "");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      el.disabled = false;
    }
  }

  function openStartExamModal(exam) {
    const monitoring = exam.monitoring_mode !== "off";
    openModal({
      title: `شروع ${exam.title}`,
      subtitle: "پیش از ورود، موارد دسترسی و پایش را بررسی کنید.",
      body: `<form id="start-exam-form" data-form="start-exam" data-id="${exam.id}" class="stack">
        ${monitoring ? `<div class="start-hero"><span class="start-hero-icon">${icon(exam.monitoring_mode === "camera" ? "camera" : "monitor")}</span><div><strong>${exam.monitoring_mode === "camera" ? "دوربین شما در طول آزمون فعال است" : "رویدادهای مرورگر شما پایش می‌شود"}</strong><small>${exam.monitoring_mode === "camera" ? "هر ۹۰ ثانیه یک تصویر برای بررسی انسانی ذخیره می‌شود و می‌توانید آن را در پنل کنار آزمون ببینید." : "تغییر تب، خروج از پنجره و خروج از تمام‌صفحه ثبت می‌شود."}</small></div></div>` : ""}
        ${exam.requires_code ? `<div class="field"><label for="start-access-code">کد دسترسی آزمون</label><input class="input dir-ltr" id="start-access-code" name="access_code" maxlength="64" required autocomplete="off" placeholder="کد دریافتی از مدرس" /><p class="field-help">این کد فقط برای شروع آزمون استفاده می‌شود.</p></div>` : ""}
        ${monitoring ? `<div class="consent-box"><div class="consent-head">${icon("shield")}<div><strong>اطلاعیه پایش</strong><p>در این آزمون رویدادهای مرورگر${exam.monitoring_mode === "camera" ? " و دوربین" : ""} برای کمک به بررسی انسانی ثبت می‌شود. امتیاز ریسک اثبات تقلب نیست.</p></div></div><label class="check"><input type="checkbox" name="consent" required /> اطلاعیه را خواندم و با ثبت رویدادهای پایش موافقم.</label></div>` : ""}
        <div class="inline-alert info">${icon("clock")} زمان آزمون پس از شروع، توسط سرور کنترل می‌شود.</div>
        <div class="field-error" id="modal-error" role="alert"></div>
      </form>`,
      footer: `<button class="btn" data-action="close-modal">انصراف</button><button class="btn btn-primary" type="submit" form="start-exam-form">${icon("play")} ورود به آزمون</button>`,
    });
  }

  async function startExamRequest(examId, accessCode = "") {
    const disclosure = await api("/monitoring/disclosure/");
    const attempt = await api(`/student/exams/${examId}/start/`, {
      method: "POST",
      body: JSON.stringify({ access_code: accessCode, consent_version: disclosure.version }),
    });
    closeModal();
    // Fullscreen must be requested from the click that started the exam, before navigation.
    state.proctorSecure = attempt.monitoring_mode !== "off";
    if (state.proctorSecure && localStorage.getItem("eg-autofullscreen") !== "false") window.ExamGuardProctor?.requestFullscreen?.();
    toast("آزمون شروع شد. موفق باشید!", "success", "شروع");
    navigate(`#/attempts/${attempt.id}`);
  }

  async function openShareExamModal(el) {
    const exam = examFromElement(el);
    if (exam.status !== "published") return toast("ابتدا آزمون را منتشر کنید.", "warning");
    el.disabled = true;
    try {
      const share = await api(`/exams/${exam.id}/share-link/`, { method: "POST", body: JSON.stringify({}) });
      openModal({
        title: "اشتراک‌گذاری آزمون",
        subtitle: "لینک امن و محدود به ۹۰ روز؛ کد دسترسی جداگانه ارسال شود.",
        size: "modal-lg",
        body: `<div class="stack-lg">
          <div class="share-preview"><span class="share-preview-icon">${icon("external")}</span><div><strong>${esc(exam.title)}</strong><p>دانشجو با حساب خود وارد می‌شود و تمام کنترل‌های دسترسی برای او اجرا خواهد شد.</p></div></div>
          <div class="field"><label for="share-url">لینک شرکت در آزمون</label><div class="copy-field"><input class="input dir-ltr" id="share-url" value="${esc(share.url)}" readonly /><button class="btn btn-primary" type="button" data-action="copy-text" data-copy-target="share-url">${icon("clipboard")} کپی لینک</button></div></div>
          <div class="field"><label for="share-code">کد دسترسی</label><div class="copy-field"><input class="input dir-ltr code-value" id="share-code" value="${esc(share.access_code || "بدون کد دسترسی")}" readonly /><button class="btn" type="button" data-action="copy-text" data-copy-target="share-code" ${share.access_code ? "" : "disabled"}>${icon("clipboard")} کپی کد</button></div><p class="field-help">لینک به‌تنهایی کد دسترسی را دور نمی‌زند. با تولید کد جدید، کد قبلی از کار می‌افتد.</p></div>
          <div class="inline-alert info">${icon("lock")} لینک امضاشده است و اطلاعات سوالات، پاسخ‌ها یا شرکت‌کنندگان را نمایش نمی‌دهد.</div>
        </div>`,
        footer: `<button class="btn" data-action="rotate-access-code" data-id="${exam.id}">${icon("refresh")} کد جدید</button><button class="btn btn-primary" data-action="close-modal">تمام</button>`,
      });
    } catch (error) {
      toast(error.message, "error");
    } finally {
      el.disabled = false;
    }
  }

  async function copyText(inputId, button) {
    const input = document.getElementById(inputId);
    if (!input) return;
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (_) {
      input.focus();
      input.select();
      document.execCommand("copy");
    }
    const original = button.innerHTML;
    button.innerHTML = `${icon("check")} کپی شد`;
    setTimeout(() => { button.innerHTML = original; }, 1600);
    toast("در حافظه کپی شد.", "success", "کپی");
  }

  function openModal({ title, subtitle = "", body, footer = "", size = "" }) {
    state.lastFocused = document.activeElement;
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-head"><div><h3 id="modal-title">${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div><button class="icon-btn" data-action="close-modal" aria-label="بستن">${icon("x")}</button></header><div class="modal-body">${body}</div>${footer ? `<footer class="modal-foot">${footer}</footer>` : ""}</section></div>`;
    document.body.classList.add("modal-open");
    setTimeout(() => {
      const first = modalRoot.querySelector("input, select, textarea, button");
      first?.focus();
    }, 30);
  }

  function closeModal() {
    if (!modalRoot.innerHTML) return;
    modalRoot.innerHTML = "";
    document.body.classList.remove("modal-open");
    if (state.lastFocused && document.contains(state.lastFocused)) state.lastFocused.focus();
  }

  function openCreateExamModal() {
    openModal({
      title: "ساخت آزمون جدید",
      subtitle: "اطلاعات اصلی آزمون را وارد کنید.",
      size: "modal-lg",
      body: `<form id="create-exam-form" data-form="create-exam" class="form-grid">
        <div class="field full"><label for="exam-title">عنوان آزمون</label><input class="input" id="exam-title" name="title" placeholder="مثلاً آزمون میان‌ترم برنامه‌نویسی" required /></div>
        <div class="field full"><label for="exam-description">توضیحات</label><textarea class="textarea" id="exam-description" name="description" placeholder="توضیح کوتاهی برای دانشجویان"></textarea></div>
        <div class="field"><label for="exam-duration">مدت زمان (دقیقه)</label><input class="input" id="exam-duration" name="duration_minutes" type="number" min="1" max="1440" value="30" required /></div>
        <div class="field"><label for="exam-attempts">حداکثر تلاش</label><input class="input" id="exam-attempts" name="max_attempts" type="number" min="1" max="20" value="1" required /></div>
        <div class="field"><label for="exam-passing">نمره قبولی (درصد)</label><input class="input" id="exam-passing" name="passing_score" type="number" min="0" max="100" step="0.01" value="50" required /></div>
        <div class="field"><label for="exam-access-code">کد دسترسی (اختیاری)</label><input class="input dir-ltr" id="exam-access-code" name="access_code" maxlength="64" placeholder="مثلاً EXAM-1403" autocomplete="off" /></div>
        <div class="field"><label for="exam-mode">نوع پایش</label><select class="select" id="exam-mode" name="monitoring_mode"><option value="off">بدون پایش</option><option value="browser">پایش مرورگر</option><option value="camera">پایش مرورگر و دوربین</option></select></div>
        <div class="field"><label for="exam-start">زمان شروع (اختیاری)</label><input class="input" id="exam-start" name="starts_at" type="datetime-local" /></div>
        <div class="field"><label for="exam-end">زمان پایان (اختیاری)</label><input class="input" id="exam-end" name="ends_at" type="datetime-local" /></div>
        <label class="check full"><input type="checkbox" name="audio_monitoring" /> پایش فعالیت صوتی فعال باشد</label>
        <div class="field-error full" id="modal-error" role="alert"></div>
      </form>`,
      footer: `<button class="btn" data-action="close-modal">انصراف</button><button class="btn btn-primary" type="submit" form="create-exam-form">${icon("plus")} ساخت آزمون</button>`,
    });
  }

  function openQuestionModal(examId) {
    openModal({
      title: "افزودن سوال",
      subtitle: "نوع سوال و پاسخ صحیح را مشخص کنید.",
      size: "modal-lg",
      body: `<form id="question-form" data-form="question" data-id="${examId}" class="form-grid">
        <div class="field"><label for="question-type">نوع سوال</label><select class="select" id="question-type" name="type" data-input="question-type"><option value="mcq">چندگزینه‌ای</option><option value="true_false">درست / نادرست</option><option value="short">پاسخ کوتاه</option><option value="descriptive">تشریحی</option></select></div>
        <div class="field"><label for="question-points">نمره</label><input class="input" id="question-points" name="points" type="number" min="0.01" step="0.01" value="1" required /></div>
        <div class="field full"><label for="question-text">متن سوال</label><textarea class="textarea" id="question-text" name="text" required></textarea></div>
        <div class="field full" data-question-field="mcq"><label for="question-choices">گزینه‌ها (هر خط یک گزینه، گزینه اول صحیح است)</label><textarea class="textarea" id="question-choices" name="choices" placeholder="گزینه صحیح&#10;گزینه دوم&#10;گزینه سوم&#10;گزینه چهارم"></textarea></div>
        <div class="field" data-question-field="true_false" hidden><label for="question-tf">پاسخ صحیح</label><select class="select" id="question-tf" name="tf_answer"><option value="true">درست</option><option value="false">نادرست</option></select></div>
        <div class="field full" data-question-field="short" hidden><label for="question-answers">پاسخ‌های پذیرفته‌شده (با خط جدید جدا کنید)</label><textarea class="textarea" id="question-answers" name="accepted_answers"></textarea></div>
        <div class="field-error full" id="modal-error" role="alert"></div>
      </form>`,
      footer: `<button class="btn" data-action="close-modal">انصراف</button><button class="btn btn-primary" type="submit" form="question-form">${icon("plus")} افزودن سوال</button>`,
    });
    updateQuestionFields();
  }

  function updateQuestionFields() {
    const type = document.getElementById("question-type")?.value;
    document.querySelectorAll("[data-question-field]").forEach((el) => {
      el.hidden = el.dataset.questionField !== type;
    });
  }

  async function renderAttempts() {
    app.innerHTML = loadingShell("attempts", "تلاش‌های من");
    try {
      const attempts = await api("/student/attempts/");
      const content = `<div class="page-head"><div><h2>تلاش‌های من</h2><p>وضعیت و نتایج آزمون‌هایی که در آن‌ها شرکت کرده‌اید.</p></div><a class="btn btn-primary" href="#/exams">${icon("book")} آزمون‌های در دسترس</a></div>
        ${attempts.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>آزمون</th><th>تلاش</th><th>وضعیت</th><th>زمان شروع</th><th>نتیجه</th><th>عملیات</th></tr></thead><tbody>${attempts.map((a) => `<tr><td><strong>${esc(a.exam.title)}</strong></td><td>${num(a.attempt_number)}</td><td>${statusBadge(a.status)}</td><td>${esc(date(a.started_at))}</td><td>${a.result?.results_available ? `${num(a.result.percent)}٪` : "—"}</td><td><a class="btn btn-soft btn-sm" href="#/attempts/${a.id}">${a.status === "in_progress" ? "ادامه آزمون" : "مشاهده"} ${icon("arrowLeft")}</a></td></tr>`).join("")}</tbody></table></div>` : emptyState("clipboard", "هنوز در آزمونی شرکت نکرده‌اید", "اولین آزمون خود را از فهرست آزمون‌های در دسترس شروع کنید.", `<a class="btn btn-primary" href="#/exams">${icon("play")} مشاهده آزمون‌ها</a>`)}`;
      app.innerHTML = renderShell(content, "attempts", "تلاش‌های من");
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "attempts", "تلاش‌های من");
    }
  }

  async function loadAttempt(id) {
    const attempt = await api(`/attempts/${id}/`);
    state.currentAttempt = attempt;
    state.serverOffset = new Date(attempt.server_time).getTime() - Date.now();
    return attempt;
  }

  async function renderAttempt(id) {
    app.innerHTML = `<div class="runner-page"><div class="runner-header"><div class="runner-title"><span class="brand-mark">${icon("shield")}</span><div><h1>در حال بارگذاری آزمون...</h1><p>لطفاً صبر کنید</p></div></div></div><div style="padding:40px;text-align:center" class="muted">در حال آماده‌سازی سوالات...</div></div>`;
    try {
      const attempt = await loadAttempt(id);
      if (attempt.status === "in_progress") renderRunner(attempt);
      else renderAttemptResult(attempt);
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "attempts", "آزمون");
    }
  }

  function renderRunner(attempt) {
    const questions = attempt.questions || [];
    if (!questions.length) {
      app.innerHTML = renderShell(errorState(new Error("این آزمون سوالی ندارد.")), "attempts", "آزمون");
      return;
    }
    state.questionIndex = Math.min(state.questionIndex, questions.length - 1);
    const q = questions[state.questionIndex];
    const answer = attempt.answers?.[q.id] || {};
    const answered = questions.filter((item) => {
      const a = attempt.answers?.[item.id];
      return a && (a.selected_choice || a.bool_value !== null && a.bool_value !== undefined || (a.text_value || "").trim());
    }).length;
    const progress = Math.round(answered / questions.length * 100);
    const monitoring = attempt.monitoring_mode !== "off";

    app.innerHTML = `<div class="runner-page ${state.proctorSecure && monitoring ? "secure" : ""}">
      <header class="runner-header">
        <div class="runner-title"><span class="brand-mark">${icon("shield")}</span><div><h1>${esc(attempt.exam.title)}</h1><p>${monitoring ? badge("پایش فعال", "badge-info") : "آزمون بدون پایش"} · ذخیره خودکار پاسخ‌ها</p></div></div>
        <div class="row"><div class="runner-timer" id="runner-timer">${icon("clock")}<strong>--:--</strong></div><button class="btn btn-primary" data-action="submit-attempt">${icon("check")}<span class="runner-submit-text">پایان آزمون</span></button></div>
      </header>
      <main class="runner-layout" id="main-content">
        <section class="question-card">
          <div class="question-head"><div><span class="question-number">${icon("file")} سوال ${num(state.questionIndex + 1)} از ${num(questions.length)}</span><h2>${esc(q.text)}</h2></div><span class="question-points">${num(q.points)} نمره</span></div>
          <div id="answer-area">${renderAnswerInput(q, answer)}</div>
          <div class="question-footer"><span class="save-state" id="save-state">${icon("checkCircle")} پاسخ‌ها به‌صورت خودکار ذخیره می‌شوند</span><div class="row"><button class="btn" data-action="navigate-question" data-index="${state.questionIndex - 1}" ${state.questionIndex === 0 ? "disabled" : ""}>${icon("arrowRight")} قبلی</button><button class="btn btn-primary" data-action="navigate-question" data-index="${state.questionIndex + 1}" ${state.questionIndex === questions.length - 1 ? "disabled" : ""}>بعدی ${icon("arrowLeft")}</button></div></div>
        </section>
        <aside class="runner-side">
          ${monitoring ? proctorPanel() : ""}
          <section class="card card-pad"><div class="row-between" style="margin-bottom:14px"><h3 class="panel-title">پیشرفت آزمون</h3><span class="text-primary" style="font-weight:800">${num(progress)}٪</span></div><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div><p class="panel-subtitle" style="margin-top:10px">${num(answered)} از ${num(questions.length)} سوال پاسخ داده شده</p></section>
          <section class="card card-pad"><h3 class="panel-title" style="margin-bottom:14px">نقشه سوالات</h3><div class="palette">${questions.map((item, index) => `<button class="palette-btn ${index === state.questionIndex ? "current" : ""} ${isAnswered(item, attempt.answers?.[item.id]) ? "answered" : ""}" data-action="navigate-question" data-index="${index}" aria-label="سوال ${num(index + 1)}">${num(index + 1)}</button>`).join("")}</div><div class="palette-legend"><span><i></i> بی‌پاسخ</span><span class="answered"><i></i> پاسخ‌داده‌شده</span><span class="current"><i></i> فعلی</span></div></section>
          <section class="card card-pad"><div class="row" style="align-items:flex-start">${icon("info")}<p class="text-soft" style="font-size:11px">پاسخ‌ها پس از هر تغییر ذخیره می‌شوند. پیش از پایان آزمون، پاسخ‌های خود را مرور کنید.</p></div></section>
        </aside>
      </main>
      ${monitoring && attempt.monitoring_mode === "camera" ? presenceGate() : ""}
    </div>`;

    // Paint the gate from the server payload immediately: a reloaded page must
    // open dimmed and locked, not wait for the first presence heartbeat.
    if (monitoring) paintPresenceGate(attempt.presence || { paused: false }, { changed: false });
    const timerEl = document.getElementById("runner-timer");
    const updateTimer = () => {
      if (!timerEl) return;
      const remaining = Math.max(0, Math.floor((new Date(attempt.expires_at).getTime() - (Date.now() + state.serverOffset)) / 1000));
      const h = Math.floor(remaining / 3600);
      const m = Math.floor((remaining % 3600) / 60);
      const s = remaining % 60;
      timerEl.querySelector("strong").textContent = `${num(String(h).padStart(2, "0"))}:${num(String(m).padStart(2, "0"))}:${num(String(s).padStart(2, "0"))}`;
      timerEl.classList.toggle("danger", remaining < 300);
      if (remaining <= 0) {
        clearInterval(state.timer);
        loadAttempt(attempt.id).then((fresh) => renderAttemptResult(fresh)).catch(() => toast("زمان آزمون به پایان رسید.", "warning"));
      }
    };
    updateTimer();
    state.timer = setInterval(updateTimer, 1000);
    if (attempt.monitoring_mode !== "off") {
      const secure = state.proctorSecure;
      requestAnimationFrame(() => {
        if (!state.proctorActive) startProctoring(attempt);
        paintProctorLog();
        if (secure) {
          const button = document.querySelector('[data-action="proctor-fullscreen"]');
          if (button) button.classList.add("btn-primary");
        }
      });
    }
  }

  /* ------------------------------------------------------------------ proctoring */

  const proctorEventLabels = {
    MONITORING_STARTED: "پایش آغاز شد",
    MONITORING_DEGRADED: "پایش با محدودیت ادامه دارد",
    TAB_VISIBILITY_CHANGED: "تغییر تب",
    TAB_RETURNED: "بازگشت به تب آزمون",
    WINDOW_FOCUS_LOST: "خروج از پنجره آزمون",
    FOCUS_RESTORED: "بازگشت تمرکز",
    FULLSCREEN_ENTERED: "ورود به حالت تمام‌صفحه",
    FULLSCREEN_EXITED: "خروج از حالت تمام‌صفحه",
    PAGE_RELOADED: "بارگذاری دوباره صفحه",
    CONNECTION_INTERRUPTED: "قطع اتصال",
    RECONNECTED: "اتصال دوباره",
    FACE_NOT_DETECTED: "چهره در کادر نیست",
    MULTIPLE_FACES_DETECTED: "بیش از یک چهره",
    FACE_OUT_OF_FRAME: "چهره خارج از مرکز کادر",
    CAMERA_INTERRUPTED: "قطع جریان دوربین",
    CAMERA_OCCLUDED: "دوربین پوشیده یا نور کم",
    CAMERA_PERMISSION_LOST: "از دست رفتن دسترسی دوربین",
    AUDIO_ACTIVITY_DETECTED: "صدای محیط شناسایی شد",
    MICROPHONE_DISCONNECTED: "قطع میکروفون",
    FACE_PRESENCE_RESTORED: "چهره دوباره دیده شد",
    ATTEMPT_EXPIRED_NO_PRESENCE: "پایان آزمون بدون حضور در کادر",
  };

  const proctorSeverity = {
    FACE_NOT_DETECTED: "medium",
    MULTIPLE_FACES_DETECTED: "high",
    FACE_OUT_OF_FRAME: "low",
    CAMERA_INTERRUPTED: "high",
    CAMERA_OCCLUDED: "medium",
    CAMERA_PERMISSION_LOST: "high",
    TAB_VISIBILITY_CHANGED: "medium",
    WINDOW_FOCUS_LOST: "low",
    FULLSCREEN_EXITED: "medium",
    CONNECTION_INTERRUPTED: "low",
    AUDIO_ACTIVITY_DETECTED: "low",
    PAGE_RELOADED: "low",
  };

  function startProctoring(attempt) {
    const proctor = window.ExamGuardProctor;
    if (!proctor || attempt.monitoring_mode === "off") return;
    state.proctorStatus = null;
    state.proctorLog = [];
    state.proctorActive = true;
    proctor.start({
      attemptId: attempt.id,
      monitoringMode: attempt.monitoring_mode,
      audioMonitoring: Boolean(attempt.audio_monitoring),
      snapshotInterval: attempt.snapshot_interval_seconds || 90,
      getAccess: () => getTokens().access,
      initialPresence: attempt.presence || null,
      onPresence: (presence, meta) => {
        state.presence = presence;
        paintPresenceGate(presence, meta);
      },
      onStatus: (status) => {
        state.proctorStatus = status;
        paintProctorPanel(status);
        paintPresencePanel(status);
      },
      onEvent: (event) => {
        state.proctorLog.unshift(event);
        state.proctorLog = state.proctorLog.slice(0, 40);
        paintProctorLog();
      },
      onStream: (stream) => {
        if (localStorage.getItem("eg-camera-preview") === "false") return;
        const view = document.getElementById("proctor-view");
        if (view) {
          view.classList.remove("is-empty");
          view.querySelector(".proctor-empty")?.remove();
          proctor.mountPreview(view, stream);
        }
      },
      onSnapshot: () => {
        const chip = document.getElementById("proctor-snapshot-chip");
        if (chip) chip.textContent = "ذخیره شد";
      },
      onStop: () => {
        state.proctorActive = false;
        state.proctorStatus = null;
      },
    }).catch(() => {
      state.proctorActive = false;
      paintProctorPanel({ active: false, camera: "unavailable" });
    });
  }

  function proctorPanel() {
    const attempt = state.currentAttempt || {};
    const camera = attempt.monitoring_mode === "camera";
    const status = state.proctorStatus || {};
    const cameraState = status.camera || (camera ? "off" : "off");
    const camClass = cameraState === "ok" ? "ok" : cameraState === "off" ? "" : "bad";
    const socketOk = status.socket === "online";
    return `<section class="proctor-panel" id="proctor-panel" aria-label="پایش آزمون">
      <div class="proctor-head">
        <strong>${icon("shield")} ${camera ? "پایش دوربین و مرورگر" : "پایش مرورگر"}</strong>
        <span class="proctor-state" id="proctor-state">${status.active === false ? "غیرفعال" : "در حال اتصال..."}</span>
      </div>
      ${camera ? `<div class="proctor-view is-empty" id="proctor-view">
        <div class="proctor-empty">${icon("camera")}<span>دوربین در حال اتصال است…<br />دسترسی دوربین را در مرورگر تأیید کنید.</span></div>
        <span class="proctor-frame-corner tl"></span><span class="proctor-frame-corner tr"></span>
        <span class="proctor-frame-corner bl"></span><span class="proctor-frame-corner br"></span>
        <span class="proctor-badge"><span class="dot"></span> زنده</span>
      </div>` : `<div class="inline-alert info">${icon("eye")} رویدادهای مرورگر (تغییر تب، خروج از پنجره، خارج شدن از تمام‌صفحه) برای بررسی انسانی ثبت می‌شود.</div>`}
      <div class="proctor-chips">
        ${camera ? `<span class="proctor-chip ${camClass}">${icon("camera")} ${cameraState === "ok" ? "دوربین فعال" : cameraState === "denied" ? "دسترسی رد شد" : "دوربین قطع"}</span>
        <span class="proctor-chip ${status.faces > 1 ? "bad" : status.faces === 1 ? "ok" : ""}">${icon("user")} ${status.faces === null || status.faces === undefined ? "در حال تشخیص چهره" : status.faces === 1 ? "یک چهره در کادر" : status.faces === 0 ? "چهره‌ای دیده نمی‌شود" : `${num(status.faces)} چهره`}</span>` : ""}
        ${camera ? `<span class="proctor-chip" id="presence-chip">${icon("user")} در حال بررسی چهره</span>` : ""}
        <span class="proctor-chip ${socketOk ? "ok" : status.transport === "rest" ? "" : "warn"}">${icon("wifi")} ${socketOk ? "ارتباط زنده" : status.transport === "rest" ? "ارسال دوره‌ای" : "اتصال مجدد"}</span>
        <span class="proctor-chip ${attempt.audio_monitoring ? "ok" : ""}">${icon("mic")} ${attempt.audio_monitoring ? `صدا ${Math.round((status.audioLevel || 0) * 100)}٪` : "میکروفون خاموش"}</span>
      </div>
      ${camera ? `<div class="proctor-meter" aria-hidden="true"><i id="proctor-audio-meter" style="width:${Math.round((status.audioLevel || 0) * 100)}%"></i></div>` : ""}
      <div class="proctor-actions">
        <button class="btn btn-xs" data-action="proctor-expand" id="proctor-expand">${icon("maximize")} بزرگ‌نمایی</button>
        <button class="btn btn-xs" data-action="proctor-reconnect">${icon("refresh")} اتصال دوبارهٔ دوربین</button>
        <button class="btn btn-xs" data-action="proctor-fullscreen">${icon("monitor")} تمام‌صفحه</button>
        <button class="btn btn-xs" data-action="proctor-snapshot">${icon("camera")} تصویر الان</button>
      </div>
      <p class="proctor-note">${icon("info")} تصاویر دوره‌ای برای بررسی انسانی ذخیره می‌شود. امتیاز ریسک به‌تنهایی هرگز باعث رد یا قبولی نمی‌شود.</p>
      <div class="proctor-log" id="proctor-log"></div>
    </section>`;
  }

  function presenceGate() {
    const presence = state.presence || state.currentAttempt?.presence || {};
    const paused = Boolean(presence.paused);
    return `<div class="presence-gate ${paused ? "is-paused" : ""}" id="presence-gate" role="alertdialog" aria-modal="true" aria-labelledby="presence-title" ${paused ? "" : "hidden"}>
      <div class="presence-gate-card">
        <span class="presence-gate-icon" aria-hidden="true">${icon("camera")}</span>
        <h2 id="presence-title">آزمون موقتاً متوقف شده است</h2>
        <p class="presence-gate-lead">دوربین چهرهٔ شما را نمی‌بیند. برای ادامهٔ آزمون، در کادر دوربین قرار بگیرید و به نور کافی نگاه کنید.</p>
        <ul class="presence-gate-list">
          <li>${icon("user")} چهرهٔ شما کامل در کادر باشد</li>
          <li>${icon("sun")} نور اتاق کافی و دوربین پوشیده نباشد</li>
          <li>${icon("clock")} زمان آزمون متوقف نمی‌شود؛ فقط پاسخ‌دادن قفل است</li>
        </ul>
        <div class="presence-gate-status"><span class="dot"></span><span id="presence-gate-status">در حال بررسی تصویر دوربین…</span></div>
        <button class="btn btn-primary" data-action="presence-resume" id="presence-resume">${icon("check")} من در کادر هستم</button>
        <p class="presence-gate-note" id="presence-gate-note">${presence.strikes ? `${num(presence.strikes)} بار از کادر خارج شده‌اید و این موارد در گزارش مدرس ثبت می‌شود.` : "این وضعیت برای مدرس ثبت می‌شود."}</p>
      </div>
    </div>`;
  }

  function paintPresenceGate(presence, meta = {}) {
    const gate = document.getElementById("presence-gate");
    const paused = Boolean(presence?.paused);
    // The page itself dims and stops accepting input while paused.
    document.documentElement.classList.toggle("presence-paused", paused);
    const page = document.querySelector(".runner-page");
    if (page) page.classList.toggle("presence-locked", paused);
    if (!gate) return;
    gate.hidden = !paused;
    if (paused) {
      if (meta.changed) toast("آزمون متوقف شد: چهره‌ای در کادر دوربین دیده نمی‌شود.", "warning", "پایش حضور");
      const label = document.getElementById("presence-gate-status");
      if (label) label.textContent = presence.facePresent === false ? "چهره‌ای شناسایی نشد؛ در کادر دوربین قرار بگیرید." : "در حال بررسی تصویر دوربین…";
      const note = document.getElementById("presence-gate-note");
      if (note && presence.strikes) note.textContent = `${num(presence.strikes)} بار از کادر خارج شده‌اید و این موارد در گزارش مدرس ثبت می‌شود.`;
    } else if (meta.changed) {
      toast("چهرهٔ شما دوباره دیده شد؛ آزمون ادامه یافت.", "success", "پایش حضور");
    }
    // Live class on the body so CSS can dim the whole page (not just the runner).
    document.body.classList.toggle("presence-paused", paused);
  }

  function paintPresencePanel(status) {
    const chip = document.getElementById("presence-chip");
    if (!chip) return;
    const presence = status.presence || state.presence;
    const paused = Boolean(presence?.paused);
    const faces = status.faces;
    chip.className = `proctor-chip ${paused ? "bad" : faces === 1 ? "ok" : "warn"}`;
    chip.innerHTML = `${icon("user")} ${paused ? "خارج از کادر — آزمون متوقف" : faces === 1 ? "چهره در کادر" : faces === 0 ? "چهره‌ای دیده نمی‌شود" : "در حال بررسی چهره"}`;
  }

  async function handlePresenceResume() {
    const button = document.getElementById("presence-resume");
    const label = document.getElementById("presence-gate-status");
    if (button) {
      button.disabled = true;
      button.classList.add("is-loading");
    }
    if (label) label.textContent = "در حال بررسی تصویر دوربین…";
    try {
      const result = await window.ExamGuardProctor?.resumeNow?.();
      if (label) label.textContent = result?.detail || "در حال بررسی تصویر دوربین…";
      if (result?.resumed) paintPresenceGate({ paused: false }, { changed: true });
    } catch (_) {
      if (label) label.textContent = "ارتباط برقرار نشد؛ دوباره تلاش کنید.";
    } finally {
      if (button) {
        button.disabled = false;
        button.classList.remove("is-loading");
      }
    }
  }

  function toggleProctorExpand() {
    const panel = document.getElementById("proctor-panel");
    if (!panel) return;
    const expanded = panel.classList.toggle("is-expanded");
    const button = document.getElementById("proctor-expand");
    if (button) button.innerHTML = expanded ? `${icon("minimize")} کوچک‌کردن` : `${icon("maximize")} بزرگ‌نمایی`;
    // A real fullscreen element gives the student a much bigger, lag-free preview.
    if (expanded) {
      panel.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function paintProctorPanel(status) {
    const panel = document.getElementById("proctor-panel");
    if (!panel) return;
    const label = document.getElementById("proctor-state");
    if (label) {
      const active = status.active !== false;
      label.textContent = active ? "پایش فعال" : status.camera === "denied" ? "دسترسی دوربین رد شد" : "پایش متوقف شد";
      label.style.color = active ? "var(--success)" : "var(--danger)";
    }
    panel.classList.toggle("camera-lost", Boolean(status.camera && status.camera !== "ok" && status.active !== false));
    const meter = document.getElementById("proctor-audio-meter");
    if (meter) meter.style.width = `${Math.round((status.audioLevel || 0) * 100)}%`;
    const chips = panel.querySelectorAll(".proctor-chip");
    if (chips.length >= 2) {
      const faceChip = [...chips].find((chip) => chip.textContent.includes("چهره"));
      if (faceChip) {
        const faces = status.faces;
        faceChip.className = `proctor-chip ${faces > 1 ? "bad" : faces === 1 ? "ok" : ""}`;
      }
    }
    if (status.queued !== undefined) paintProctorLog();
  }

  function paintProctorLog() {
    const log = document.getElementById("proctor-log");
    if (!log) return;
    log.innerHTML = state.proctorLog.slice(0, 6).map((event) => `<div class="proctor-log-item ${proctorSeverity[event.event_type] || ""}"><span class="dot"></span><span>${esc(proctorEventLabels[event.event_type] || event.event_type)}</span><time>${esc(new Date(event.client_timestamp || Date.now()).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }))}</time></div>`).join("");
  }

  function isAnswered(q, a) {
    if (!a) return false;
    if (q.type === "mcq") return Boolean(a.selected_choice);
    if (q.type === "true_false") return a.bool_value !== null && a.bool_value !== undefined;
    return Boolean((a.text_value || "").trim());
  }

  function renderAnswerInput(q, answer) {
    if (q.type === "mcq") {
      return `<div class="choice-list">${(q.choices || []).map((c, i) => `<button type="button" class="choice ${answer.selected_choice === c.id ? "selected" : ""}" data-action="select-choice" data-choice="${c.id}"><span class="choice-marker">${answer.selected_choice === c.id ? icon("check") : num(i + 1)}</span><span class="choice-text">${esc(c.text)}</span></button>`).join("")}</div>`;
    }
    if (q.type === "true_false") {
      return `<div class="bool-choices"><button type="button" class="choice ${answer.bool_value === true ? "selected" : ""}" data-action="select-bool" data-value="true"><span class="choice-marker">${answer.bool_value === true ? icon("check") : "۱"}</span><span class="choice-text">درست</span></button><button type="button" class="choice ${answer.bool_value === false ? "selected" : ""}" data-action="select-bool" data-value="false"><span class="choice-marker">${answer.bool_value === false ? icon("check") : "۲"}</span><span class="choice-text">نادرست</span></button></div>`;
    }
    return `<textarea class="textarea" id="answer-text" data-input="answer-text" placeholder="پاسخ خود را اینجا بنویسید...">${esc(answer.text_value || "")}</textarea>`;
  }

  async function saveCurrentAnswer(patch) {
    const attempt = state.currentAttempt;
    if (!attempt || attempt.status !== "in_progress") return;
    const q = attempt.questions[state.questionIndex];
    if (!q) return;
    const seq = ++state.saveSequence;
    const saveState = document.getElementById("save-state");
    if (saveState) {
      saveState.className = "save-state saving";
      saveState.innerHTML = `${icon("refresh")} در حال ذخیره...`;
    }
    const payload = { question: q.id, ...patch };
    try {
      await api(`/attempts/${attempt.id}/answers/`, { method: "PUT", body: JSON.stringify(payload) });
      attempt.answers = attempt.answers || {};
      attempt.answers[q.id] = { ...(attempt.answers[q.id] || {}), ...patch };
      if (seq === state.saveSequence && saveState) {
        saveState.className = "save-state saved";
        saveState.innerHTML = `${icon("checkCircle")} ذخیره شد`;
      }
      updateRunnerProgress();
    } catch (error) {
      if (seq === state.saveSequence && saveState) {
        saveState.className = "save-state";
        saveState.innerHTML = `${icon("alert")} ذخیره نشد؛ دوباره تلاش کنید`;
      }
      toast(error.message, "error");
    }
  }

  function updateRunnerProgress() {
    const attempt = state.currentAttempt;
    if (!attempt) return;
    const questions = attempt.questions || [];
    const answered = questions.filter((q) => isAnswered(q, attempt.answers?.[q.id])).length;
    const progress = Math.round(answered / questions.length * 100);
    document.querySelectorAll(".palette-btn").forEach((btn, index) => {
      btn.classList.toggle("answered", isAnswered(questions[index], attempt.answers?.[questions[index].id]));
    });
    const fill = document.querySelector(".progress-fill");
    if (fill) fill.style.width = `${progress}%`;
    const label = document.querySelector(".runner-side .panel-subtitle");
    if (label) label.textContent = `${num(answered)} از ${num(questions.length)} سوال پاسخ داده شده`;
    const pct = document.querySelector(".runner-side .text-primary");
    if (pct) pct.textContent = `${num(progress)}٪`;
  }

  function renderAttemptResult(attempt) {
    clearInterval(state.timer);
    if (state.proctorActive) {
      window.ExamGuardProctor?.stop("finished");
      state.proctorActive = false;
      state.proctorStatus = null;
    }
    const result = attempt.result || {};
    const questions = attempt.questions || [];
    const content = `<div class="page-head"><div><div class="row" style="margin-bottom:8px">${statusBadge(attempt.status)}</div><h2>${esc(attempt.exam.title)}</h2><p>${esc(date(attempt.submitted_at || attempt.expires_at))}</p></div><a class="btn" href="#/attempts">${icon("arrowRight")} بازگشت به تلاش‌ها</a></div>
      ${result.results_available ? `<section class="welcome-card"><div><h2>نمره شما: ${num(result.score)} از ${num(result.max_score)}</h2><p>درصد: ${num(result.percent)}٪ · ${result.passed ? "قبول شدید" : "قبول نشدید"}</p></div><span class="badge badge-success" style="background:rgba(255,255,255,.15);color:#fff;font-size:14px;padding:10px 16px">${result.passed ? "قبول" : "نیاز به تلاش بیشتر"}</span></section>` : `<section class="card card-pad row-between"><div><h3 class="panel-title">${attempt.status === "in_progress" ? "آزمون در حال انجام است" : "آزمون ثبت شد"}</h3><p class="panel-subtitle">${attempt.needs_grading ? "نتیجه پس از تصحیح سوالات تشریحی منتشر خواهد شد." : "نتایج هنوز توسط مدرس منتشر نشده است."}</p></div>${icon("clipboard")}</section>`}
      <section class="card card-pad" style="margin-top:22px"><div class="panel-head"><div><h3 class="panel-title">پاسخ‌های ثبت‌شده</h3><p class="panel-subtitle">خلاصه پاسخ‌های شما</p></div></div><div class="stack">${questions.map((q, i) => { const a = attempt.answers?.[q.id] || {}; let value = "بی‌پاسخ"; if (q.type === "mcq") value = q.choices?.find((c) => c.id === a.selected_choice)?.text || value; else if (q.type === "true_false") value = a.bool_value === true ? "درست" : a.bool_value === false ? "نادرست" : value; else value = a.text_value || value; return `<div class="setting-row"><div><strong>${num(i + 1)}. ${esc(q.text)}</strong><p>${esc(value)}</p></div>${badge(`${num(q.points)} نمره`, "badge-neutral")}</div>`; }).join("")}</div></section>`;
    app.innerHTML = renderShell(content, "attempts", "نتیجه آزمون");
  }

  async function renderMonitor(id) {
    if (state.demo) {
      renderDemoMonitor(id || "demo");
      return;
    }
    if (!id) {
      app.innerHTML = loadingShell("monitor", "پایش زنده");
      try {
        const exams = await api("/exams/");
        const published = exams.filter((e) => e.status === "published");
        const content = `<div class="page-head"><div><h2>پایش زنده</h2><p>آزمون مورد نظر را برای مشاهده شرکت‌کنندگان انتخاب کنید.</p></div></div>${published.length ? `<div class="exam-grid">${published.map((e) => `<article class="exam-card card-hover"><div class="exam-card-top"><span class="exam-icon">${icon("activity")}</span>${badge("زنده", "badge-success badge-live")}</div><h3>${esc(e.title)}</h3><p>${esc(e.description || "پایش زنده شرکت‌کنندگان")}</p><div class="exam-card-foot"><span class="muted">${num(e.question_count)} سوال</span><a class="btn btn-primary btn-sm" href="#/monitor/${e.id}">ورود به پایش ${icon("arrowLeft")}</a></div></article>`).join("")}</div>` : emptyState("activity", "آزمون منتشرشده‌ای وجود ندارد", "پس از انتشار آزمون، پایش زنده در دسترس خواهد بود.")}`;
        app.innerHTML = renderShell(content, "monitor", "پایش زنده");
      } catch (error) {
        app.innerHTML = renderShell(errorState(error), "monitor", "پایش زنده");
      }
      return;
    }

    app.innerHTML = loadingShell("monitor", "پایش زنده");
    const load = async (silent = false) => {
      try {
        const [exam, snapshot] = await Promise.all([api(`/exams/${id}/`), api(`/exams/${id}/monitor/`)]);
        const participants = snapshot.participants || [];
        const events = participants.flatMap((p) => p.recent_events || []).sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at)).slice(0, 12);
        const online = participants.filter((p) => p.connection === "online").length;
        const high = participants.filter((p) => p.risk?.level === "high").length;
        const content = `<div class="page-head"><div><div class="row" style="margin-bottom:8px">${badge("زنده", "badge-success badge-live")}<span class="muted">به‌روزرسانی خودکار هر ۸ ثانیه</span></div><h2>${esc(exam.title)}</h2><p>وضعیت شرکت‌کنندگان و رویدادهای اخیر</p></div><div class="page-actions"><button class="btn" data-action="refresh-monitor">${icon("refresh")} به‌روزرسانی</button><a class="btn btn-soft" href="#/exams/${exam.id}">${icon("arrowLeft")} مدیریت آزمون</a></div></div>
          <section class="stats-grid">${statCard({ label: "شرکت‌کنندگان", value: num(participants.length), iconName: "users", color: "primary" })}${statCard({ label: "آنلاین", value: num(online), iconName: "wifi", color: "success" })}${statCard({ label: "ریسک زیاد", value: num(high), iconName: "alert", color: "danger" })}${statCard({ label: "رویدادهای اخیر", value: num(events.length), iconName: "activity", color: "info" })}</section>
          <section class="card card-pad live-wall-card"><div class="panel-head"><div><h3 class="panel-title">دیوار زندهٔ کلاس</h3><p class="panel-subtitle">آخرین تصویر هر شرکت‌کننده، هر ۵ ثانیه تازه می‌شود. روی هر تصویر بزنید تا بزرگ ببینید.</p></div><div class="row">${badge("به‌روزرسانی هر ۵ ثانیه", "badge-info")}<button class="btn btn-soft btn-sm" data-action="refresh-monitor">${icon("refresh")} تازه‌سازی</button></div></div><div class="live-wall" id="live-wall"><p class="muted" style="grid-column:1/-1;font-size:12px">در انتظار نخستین تصویر از دستگاه شرکت‌کنندگان…</p></div></section>
          ${snapshotStrip(id)}
          <div class="monitor-grid">
            <section class="card"><div class="panel-head" style="padding:22px 22px 0"><div><h3 class="panel-title">شرکت‌کنندگان</h3><p class="panel-subtitle">وضعیت اتصال، دوربین و ریسک</p></div></div>${participants.length ? participants.map((p) => {
              const presence = p.presence || {};
              const hidden = Boolean(presence.paused);
              const live = p.latest_snapshot_id ? `/api/v1/snapshots/${p.latest_snapshot_id}/image/` : null;
              return `<div class="participant-row ${hidden ? "is-away" : ""} live-row" data-action="live-watch" data-attempt="${p.attempt_id}" data-name="${esc(p.student_name)}" data-exam="${id}">
                <div class="participant-person"><span class="avatar">${esc(initials(p.student_name))}</span><div><strong>${esc(p.student_name)}</strong><small>${esc(p.student_email)}</small></div></div>
                <div class="live-cell">${live ? `<span class="live-thumb"><img src="${live}" alt="نمای زنده ${esc(p.student_name)}" loading="lazy" /><em>زنده</em></span>` : `<span class="live-thumb is-empty">${icon("camera")}<em>بدون تصویر</em></span>`}</div>
                <div><span class="status-dot ${p.connection === "online" ? "online" : "offline"}">${p.connection === "online" ? "آنلاین" : "آفلاین"}</span></div>
                <div class="participant-camera"><span class="status-dot ${p.camera === "ok" ? "online" : p.camera === "denied" ? "danger" : "warning"}">${esc(p.camera || "unknown")}</span></div>
                <div>${hidden ? badge(`خارج از کادر · ${num(presence.strikes || 0)} بار`, "badge-danger badge-live") : presence.required ? badge("در کادر", "badge-success") : badge("بدون پایش حضور", "badge-neutral")}</div>
                <div><span class="muted">${num(p.snapshot_count || 0)} تصویر · ${num((p.counts?.high || 0) + (p.counts?.medium || 0) + (p.counts?.low || 0))} رویداد</span></div>
                <div class="participant-risk">${p.risk ? riskBadge(p.risk.level) : badge("بدون ریسک", "badge-neutral")}</div>
                <div class="row" style="gap:4px"><button class="icon-btn" data-action="watch-live" data-attempt="${p.attempt_id}" data-name="${esc(p.student_name)}" aria-label="نمای زنده ${esc(p.student_name)}" title="نمای زنده">${icon("monitor")}</button><button class="icon-btn" data-action="request-snapshot" data-exam="${id}" data-attempt="${p.attempt_id}" aria-label="درخواست تصویر از ${esc(p.student_name)}" title="درخواست تصویر">${icon("camera")}</button><a class="btn btn-ghost btn-sm" href="#/report/${p.attempt_id}" aria-label="گزارش ${esc(p.student_name)}">${icon("arrowLeft")}</a></div>
              </div>`;
            }).join("") : emptyState("users", "شرکت‌کننده‌ای وجود ندارد", "پس از شروع دانشجویان، وضعیت آن‌ها اینجا نمایش داده می‌شود.")}</section>
            <aside class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">رویدادهای اخیر</h3><p class="panel-subtitle">آخرین سیگنال‌های ثبت‌شده</p></div></div><div class="event-feed">${events.length ? events.map((e) => `<div class="event-item"><span class="event-item-icon ${e.severity}">${icon(e.severity === "high" ? "alert" : e.severity === "medium" ? "eye" : "activity")}</span><div class="event-item-copy"><strong>${esc(eventLabels[e.event_type] || e.event_type)}</strong><p>${esc(e.student_name)} · ${esc(e.source_module)}</p></div><time>${esc(timeAgo(e.occurred_at))}</time></div>`).join("") : '<p class="muted">رویدادی ثبت نشده است.</p>'}</div></aside>
          </div>`;
        app.innerHTML = renderShell(content, "monitor", "پایش زنده", exam.title);
        state.monitorExamId = id;
        loadSnapshots(id);
      } catch (error) {
        if (!silent) app.innerHTML = renderShell(errorState(error), "monitor", "پایش زنده");
      }
    };
    await load();
    state.monitorTimer = setInterval(() => load(true), 8000);
    startLiveWall(id);
    connectMonitorSocket(id);
  }

  async function loadReportSnapshots(attemptId) {
    const grid = document.getElementById("report-snapshot-grid");
    if (!grid) return;
    try {
      const frames = await api(`/attempts/${attemptId}/snapshots/list/`);
      if (!frames.length) {
        grid.innerHTML = '<p class="muted" style="grid-column:1/-1;font-size:11px">تصویری برای این تلاش ثبت نشده است. آزمون بدون پایش دوربین بوده یا دسترسی دوربین رد شده است.</p>';
        return;
      }
      grid.innerHTML = frames.map((frame) => `<figure class="snapshot-card" data-action="open-snapshot" data-id="${frame.id}" data-name="${esc(frame.student_name)}"><img src="/api/v1/snapshots/${frame.id}/image/" alt="تصویر پایش" loading="lazy" /><figcaption><span>${esc(frame.trigger === "request" ? "درخواستی" : frame.trigger === "event" ? "رویدادی" : "دوره‌ای")}</span><time>${esc(new Date(frame.captured_at).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }))}</time></figcaption></figure>`).join("");
    } catch (error) {
      grid.innerHTML = `<p class="muted" style="grid-column:1/-1;font-size:11px">${esc(error.message)}</p>`;
    }
  }

  async function loadSnapshots(examId) {
    const strip = document.getElementById("live-snapshots");
    if (!strip) return;
    try {
      const snapshot = await api(`/exams/${examId}/monitor/`);
      const ids = [...new Set((snapshot.participants || []).map((p) => p.attempt_id))];
      const lists = await Promise.all(ids.slice(0, 12).map((id) => api(`/attempts/${id}/snapshots/list/`).catch(() => [])));
      const frames = lists.flat().sort((a, b) => new Date(b.captured_at) - new Date(a.captured_at)).slice(0, 8);
      if (!frames.length) return;
      strip.innerHTML = frames.map((frame) => `<figure class="snapshot-card" data-action="open-snapshot" data-id="${frame.id}" data-name="${esc(frame.student_name)}"><img src="/api/v1/snapshots/${frame.id}/image/" alt="تصویر ${esc(frame.student_name)}" loading="lazy" /><figcaption><span>${esc(frame.student_name)}</span><time>${esc(new Date(frame.captured_at).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }))}</time></figcaption></figure>`).join("");
    } catch (_) {}
  }

  /* Live wall: the newest frame of every participant, refreshed every 5s.
     One request for the whole exam instead of one per participant. */
  async function loadLiveWall(examId) {
    const wall = document.getElementById("live-wall");
    if (!wall) return;
    try {
      const data = await api(`/exams/${examId}/live-snapshots/?limit=24`);
      const counts = await api(`/exams/${examId}/monitor/`);
      const byAttempt = new Map((counts.participants || []).map((p) => [p.attempt_id, p]));
      const frames = data.frames || [];
      if (!frames.length) {
        wall.innerHTML = `<p class="muted" style="grid-column:1/-1;font-size:12px">در انتظار نخستین تصویر از دستگاه شرکت‌کنندگان… (هر ۹۰ ثانیه یا با درخواست شما)</p>`;
        return;
      }
      wall.innerHTML = frames.map((frame) => {
        const person = byAttempt.get(frame.attempt_id) || {};
        const hidden = Boolean(person.presence?.paused);
        return `<figure class="live-frame ${hidden ? "is-away" : ""}" data-action="watch-live" data-attempt="${frame.attempt_id}" data-name="${esc(frame.student_name)}" tabindex="0" role="button" aria-label="نمای زنده ${esc(frame.student_name)}">
          <img src="/api/v1/snapshots/${frame.id}/image/" alt="آخرین تصویر ${esc(frame.student_name)}" loading="lazy" />
          <figcaption><span>${esc(frame.student_name)}</span><time>${esc(timeAgo(frame.captured_at))}</time></figcaption>
          ${hidden ? `<span class="live-away-flag">${icon("alert")} خارج از کادر</span>` : `<span class="live-on-air"><i></i> زنده</span>`}
        </figure>`;
      }).join("");
    } catch (_) {}
  }

  function startLiveWall(examId) {
    clearInterval(state.liveWallTimer);
    loadLiveWall(examId);
    state.liveWallTimer = setInterval(() => loadLiveWall(examId), 5000);
  }

  function watchLive(attemptId, name, examId) {
    const existing = document.getElementById("live-watch-modal");
    if (existing) existing.remove();
    const holder = document.createElement("div");
    holder.id = "live-watch-modal";
    holder.className = "live-watch-modal";
    holder.innerHTML = `<div class="live-watch-card" role="dialog" aria-modal="true" aria-label="نمای زنده ${esc(name)}">
      <header><div class="row"><span class="avatar">${esc(initials(name))}</span><div><strong>${esc(name)}</strong><small class="muted">نمای زنده — آخرین تصویر هر ۵ ثانیه</small></div></div><button class="icon-btn" data-action="close-live-watch" aria-label="بستن">${icon("close")}</button></header>
      <div class="live-watch-body"><img id="live-watch-image" alt="نمای زنده ${esc(name)}" /><p class="live-watch-empty" id="live-watch-empty">در انتظار تصویر…</p></div>
      <footer><button class="btn btn-soft btn-sm" data-action="request-snapshot" data-attempt="${attemptId}" data-exam="${state.monitorExamId}">${icon("camera")} درخواست تصویر تازه</button><span class="live-watch-state" id="live-watch-state"><i></i> جریان زنده</span><span class="muted" id="live-watch-meta"></span></footer>
    </div>`;
    document.body.appendChild(holder);
    let stopped = false;
    const liveExam = examId || state.monitorExamId;
    // Ask the device to stream instead of waiting for the 90-second frame.
    if (liveExam) {
      api(`/exams/${liveExam}/live-preview/`, { method: "POST", body: JSON.stringify({ attempt_id: attemptId, seconds: 45 }) }).catch(() => {});
    }
    const refresh = async () => {
      if (stopped) return;
      try {
        const frames = await api(`/attempts/${attemptId}/snapshots/list/`);
        const image = document.getElementById("live-watch-image");
        const empty = document.getElementById("live-watch-empty");
        const meta = document.getElementById("live-watch-meta");
        if (frames.length && image) {
          image.src = `/api/v1/snapshots/${frames[0].id}/image/?t=${Date.now()}`;
          image.style.display = "block";
          if (empty) empty.style.display = "none";
          if (meta) meta.textContent = `آخرین تصویر: ${timeAgo(frames[0].captured_at)}`;
        }
      } catch (_) {}
    };
    refresh();
    state.liveWatchTimer = setInterval(refresh, 1500);
    state.liveWatchExtend = liveExam
      ? setInterval(() => api(`/exams/${liveExam}/live-preview/`, { method: "POST", body: JSON.stringify({ attempt_id: attemptId, seconds: 45 }) }).catch(() => {}), 15000)
      : null;
    state.liveWatchStop = () => {
      stopped = true;
      clearInterval(state.liveWatchTimer);
      clearInterval(state.liveWatchExtend);
      state.liveWatchExtend = null;
      holder.remove();
    };
  }

  function closeLiveWatch() {
    state.liveWatchStop?.();
    state.liveWatchStop = null;
  }

  function connectMonitorSocket(examId) {
    if (state.monitorSocket) {
      try { state.monitorSocket.close(4000); } catch (_) {}
      state.monitorSocket = null;
    }
    api(`/exams/${examId}/monitor-ticket/`, { method: "POST", body: JSON.stringify({}) })
      .then((ticket) => {
        const proto = location.protocol === "https:" ? "wss" : "ws";
        const socket = new WebSocket(`${proto}://${location.host}/ws/exams/${examId}/monitor/?ticket=${encodeURIComponent(ticket.ticket)}`);
        state.monitorSocket = socket;
        socket.addEventListener("message", (message) => {
          let data = null;
          try { data = JSON.parse(message.data); } catch (_) { return; }
          if (data.type === "snapshot") {
            prependLiveSnapshot(data.snapshot);
            state.snapshotTick += 1;
          }
          if (data.type === "presence" && data.presence) {
            if (data.presence.paused) toast(`خارج از کادر دوربین: ${data.presence.student_name || "شرکت‌کننده"}`, "warning", "پایش حضور");
          }
          if (data.type === "event" && data.event?.severity === "high") {
            toast(`${eventLabels[data.event.event_type] || data.event.event_type} · ${data.event.student_name}`, "warning", "رویداد مهم");
          }
        });
        socket.addEventListener("close", () => {
          if (state.monitorSocket === socket) state.monitorSocket = null;
        });
      })
      .catch(() => {});
  }

  function prependLiveSnapshot(snapshot) {
    const strip = document.getElementById("live-snapshots");
    if (!strip || !snapshot) return;
    strip.querySelector(".muted")?.closest("p")?.remove();
    const figure = document.createElement("figure");
    figure.className = "snapshot-card";
    figure.dataset.action = "open-snapshot";
    figure.dataset.id = snapshot.id;
    figure.dataset.name = snapshot.student_name || "";
    figure.innerHTML = `<img src="/api/v1/snapshots/${snapshot.id}/image/" alt="تصویر ${esc(snapshot.student_name || "")}" loading="lazy" /><figcaption><span>${esc(snapshot.student_name || "")}</span><time>${esc(new Date(snapshot.captured_at).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }))}</time></figcaption>`;
    strip.prepend(figure);
    while (strip.children.length > 8) strip.lastElementChild.remove();
  }

  function snapshotStrip(examId) {
    return `<section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">آخرین تصاویر دوربین</h3><p class="panel-subtitle">شواهد زندهٔ پایش برای بررسی انسانی؛ تصاویر تازه‌تر جایگزین می‌شوند.</p></div><div class="row"><button class="btn btn-soft btn-sm" data-action="refresh-monitor">${icon("refresh")} به‌روزرسانی</button></div></div><div class="snapshot-grid" id="live-snapshots"><p class="muted" style="grid-column:1/-1;font-size:11px">در انتظار نخستین تصویر از دستگاه شرکت‌کنندگان… (هر ۹۰ ثانیه یا با درخواست شما)</p></div></section>`;
  }

  async function renderNetworkReport(id) {
    app.innerHTML = loadingShell("reports", "گزارش شبکه");
    try {
      const [exam, report] = await Promise.all([api(`/exams/${id}/`), api(`/exams/${id}/network-report/`)]);
      const content = `<div class="page-head"><div><h2>گزارش شبکه</h2><p>${esc(exam.title)} · همبستگی آدرس‌های IP عمومی</p></div><a class="btn" href="#/exams/${exam.id}">${icon("arrowRight")} بازگشت به آزمون</a></div>
        <section class="card card-pad" style="margin-bottom:22px"><div class="row" style="align-items:flex-start">${icon("info")}<p class="text-soft">${esc(report.scope)}</p></div></section>
        <div class="dashboard-grid"><section class="stack"><h3 class="panel-title">گروه‌های IP مشترک</h3>${report.groups?.length ? report.groups.map((g) => `<article class="card card-pad"><div class="row-between"><div class="row"><span class="exam-icon">${icon("globe")}</span><div><h3 style="font-size:14px">${esc(g.ip_masked)}</h3><p class="panel-subtitle">${num(g.members?.length || 0)} شرکت‌کننده · ${num(g.overlap_minutes)} دقیقه هم‌پوشانی</p></div></div>${badge(g.uncertainty === "very_high" ? "ابهام بسیار زیاد" : "ابهام زیاد", "badge-warning")}</div><div class="stack-sm" style="margin-top:16px">${(g.members || []).map((m) => `<div class="row"><span class="avatar">${esc(initials(m.name))}</span><strong>${esc(m.name)}</strong></div>`).join("")}</div><div class="stack-sm" style="margin-top:14px">${(g.notes || []).map((n) => `<p class="muted" style="font-size:10px">• ${esc(n)}</p>`).join("")}</div></article>`).join("") : emptyState("globe", "گروه مشترکی پیدا نشد", "هیچ آدرس عمومی مشترک با هم‌پوشانی زمانی کافی وجود ندارد.")}</section>
        <aside class="stack"><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:14px">تغییر آدرس IP</h3><div class="stack-sm">${report.ip_changes?.length ? report.ip_changes.map((c) => `<div class="setting-row"><div><strong>${esc(c.student_name)}</strong><p>${esc((c.addresses || []).join(" ← "))}</p></div></div>`).join("") : '<p class="muted">تغییری ثبت نشده است.</p>'}</div></section><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:12px">محدودیت‌ها</h3><div class="stack-sm">${(report.limitations || []).map((n) => `<p class="text-soft" style="font-size:11px">• ${esc(n)}</p>`).join("")}</div></section></aside></div>`;
      app.innerHTML = renderShell(content, "reports", "گزارش شبکه", exam.title);
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "reports", "گزارش شبکه");
    }
  }

  async function renderReports() {
    if (state.demo) {
      renderDemoReports();
      return;
    }
    app.innerHTML = loadingShell("reports", "گزارش‌ها");
    try {
      const exams = await api("/exams/");
      const rows = await Promise.all(exams.slice(0, 12).map(async (exam) => {
        const attempts = await api(`/exams/${exam.id}/attempts/`);
        return { exam, attempts };
      }));
      const withAttempts = rows.filter((r) => r.attempts.length);
      const content = `<div class="page-head"><div><h2>گزارش‌ها</h2><p>از هر شرکت‌کننده، گزارش کامل ریسک و تایم‌لاین را ببینید.</p></div></div>${withAttempts.length ? `<div class="stack">${withAttempts.map(({ exam, attempts }) => `<section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">${esc(exam.title)}</h3><p class="panel-subtitle">${num(attempts.length)} شرکت‌کننده</p></div><a class="btn btn-ghost btn-sm" href="#/exams/${exam.id}">مدیریت آزمون ${icon("arrowLeft")}</a></div><div class="table-wrap"><table class="table"><thead><tr><th>دانشجو</th><th>وضعیت</th><th>نمره</th><th>گزارش</th></tr></thead><tbody>${attempts.map((a) => `<tr><td><strong>${esc(a.student_name)}</strong><br><span class="muted">${esc(a.student_email)}</span></td><td>${statusBadge(a.status)}</td><td>${a.score ?? "—"}</td><td><a class="btn btn-soft btn-sm" href="#/report/${a.id}">مشاهده گزارش ${icon("arrowLeft")}</a></td></tr>`).join("")}</tbody></table></div></section>`).join("")}</div>` : emptyState("chart", "گزارشی وجود ندارد", "پس از شرکت دانشجویان در آزمون‌ها، گزارش‌ها اینجا قرار می‌گیرند.")}`;
      app.innerHTML = renderShell(content, "reports", "گزارش‌ها");
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "reports", "گزارش‌ها");
    }
  }

  async function renderReport(id) {
    if (state.demo) {
      renderDemoReport(id);
      return;
    }
    app.innerHTML = loadingShell("reports", "گزارش شرکت‌کننده");
    try {
      const report = await api(`/attempts/${id}/report/`);
      const risk = report.risk;
      const level = risk?.level || "low";
      const riskInfo = riskLevels[level] || riskLevels.low;
      const content = `<div class="page-head"><div><h2>گزارش ${esc(report.attempt.student_name)}</h2><p>${esc(report.attempt.exam_title)} · ${esc(date(report.attempt.started_at))}</p></div><a class="btn" href="#/reports">${icon("arrowRight")} بازگشت</a></div>
        <section class="risk-summary" style="margin-bottom:22px"><div class="risk-gauge" style="--risk-score:${risk?.score || 0};--risk-color:${riskInfo.color}"><div class="risk-gauge-copy"><strong>${num(risk?.score || 0)}</strong><small>امتیاز ریسک</small></div></div><div><div class="row" style="margin-bottom:10px">${riskBadge(level)}${badge("برای بررسی انسانی", "badge-neutral")}</div><h3 style="font-size:17px;margin-bottom:8px">${esc(risk?.summary || "سیگنالی ثبت نشده است.")}</h3><p class="text-soft">${esc(report.disclaimer)}</p></div></section>
        <div class="dashboard-grid"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">تایم‌لاین یکپارچه</h3><p class="panel-subtitle">رویدادها، پاسخ‌ها و تصمیم‌های بررسی</p></div></div><div class="timeline">${(report.items || []).map((item) => `<div class="timeline-item"><span class="timeline-marker">${icon(item.kind === "event" ? "eye" : item.kind === "answer" ? "edit" : item.kind === "review" ? "check" : item.kind === "annotation" ? "file" : "clock")}</span><div class="timeline-content"><strong>${esc(item.event_type ? (eventLabels[item.event_type] || item.event_type) : item.kind === "answer" ? `پاسخ سوال ${num(item.question_number)}` : item.kind === "annotation" ? "یادداشت مدرس" : item.kind === "review" ? "بررسی رویداد" : item.label || "رویداد")}</strong><p>${esc(item.text || item.note || (item.kind === "event" ? `${item.severity} · ${item.source_module}` : ""))}</p><time>${esc(date(item.at))}</time></div></div>`).join("")}</div></section>
        <section class="card card-pad" style="margin-top:18px" id="report-snapshots"><div class="panel-head"><div><h3 class="panel-title">شواهد دوربین</h3><p class="panel-subtitle">تصاویر دوره‌ای ثبت‌شده در طول آزمون</p></div>${badge("فقط برای بررسی انسانی", "badge-neutral")}</div><div class="snapshot-grid" id="report-snapshot-grid"><p class="muted" style="font-size:11px">در حال بارگذاری…</p></div></section>
        <aside class="dashboard-side"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">یادداشت جدید</h3><p class="panel-subtitle">یادداشت به گزارش اضافه می‌شود.</p></div></div><form class="stack" data-form="annotation" data-id="${id}"><div class="field"><label for="annotation-text">متن یادداشت</label><textarea class="textarea" id="annotation-text" name="text" maxlength="2000" required></textarea></div><div id="modal-error" class="field-error"></div><button class="btn btn-primary" type="submit">${icon("plus")} افزودن یادداشت</button></form></section><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:12px">بررسی رویدادها</h3><div class="stack-sm">${(report.items || []).filter((i) => i.kind === "event").slice(0, 6).map((e) => `<div class="row-between"><div><strong style="font-size:11px">${esc(eventLabels[e.event_type] || e.event_type)}</strong><p class="muted" style="font-size:9px">${esc(e.review_status)}</p></div><button class="btn btn-soft btn-sm" data-action="review-event" data-id="${e.id}">بررسی</button></div>`).join("") || '<p class="muted">رویدادی وجود ندارد.</p>'}</div></section></aside></div>`;
      app.innerHTML = renderShell(content, "reports", "گزارش شرکت‌کننده");
      loadReportSnapshots(id);
    } catch (error) {
      app.innerHTML = renderShell(errorState(error), "reports", "گزارش شرکت‌کننده");
    }
  }

  function renderSettings() {
    const user = state.user;
    const theme = localStorage.getItem("eg-theme") || "system";
    const density = localStorage.getItem("eg-density") || "comfortable";
    const reduced = localStorage.getItem("eg-reduce-motion") === "true";
    const content = `<div class="page-head"><div><h2>تنظیمات</h2><p>حساب و ترجیحات نمایش خود را مدیریت کنید.</p></div></div><div class="settings-grid">
      <section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">اطلاعات حساب</h3><p class="panel-subtitle">نام نمایشی شما در سامانه</p></div>${icon("user")}</div><form class="stack" data-form="profile"><div class="field"><label for="profile-name">نام و نام خانوادگی</label><input class="input" id="profile-name" name="full_name" value="${esc(user.full_name)}" required /></div><div class="field"><label for="profile-email">ایمیل</label><input class="input" id="profile-email" value="${esc(user.email)}" disabled dir="ltr" /></div><div id="modal-error" class="field-error"></div><button class="btn btn-primary" type="submit" style="justify-self:start">${icon("save")} ذخیره تغییرات</button></form></section>
      <aside class="stack"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">ظاهر و تجربه</h3><p class="panel-subtitle">ترجیحات شما ذخیره می‌شود.</p></div>${icon("sun")}</div><div class="setting-row"><div><strong>پوسته</strong><p>روشن، تاریک یا خودکار</p></div><div class="segmented"><button data-action="set-theme" data-theme-choice="light">روشن</button><button data-action="set-theme" data-theme-choice="dark">تاریک</button><button data-action="set-theme" data-theme-choice="system">خودکار</button></div></div><div class="setting-row"><div><strong>تراکم رابط</strong><p>میزان فاصله بین عناصر</p></div><div class="segmented"><button data-action="set-density" data-density-choice="comfortable">راحت</button><button data-action="set-density" data-density-choice="compact">فشرده</button></div></div><div class="setting-row"><div><strong>کاهش انیمیشن</strong><p>کاهش حرکت‌های غیرضروری</p></div><label class="switch"><input type="checkbox" data-action="toggle-motion" ${reduced ? "checked" : ""} /><span></span></label></div></section><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">پایش و حریم خصوصی</h3><p class="panel-subtitle">درباره آنچه در آزمون‌های تحت پایش ثبت می‌شود.</p></div>${icon("shield")}</div><div class="setting-row"><div><strong>پیش‌نمایش دوربین</strong><p>نمایش تصویر خودتان گوشه صفحه آزمون</p></div><label class="switch"><input type="checkbox" data-action="toggle-preview" ${localStorage.getItem("eg-camera-preview") !== "false" ? "checked" : ""} /><span></span></label></div><div class="setting-row"><div><strong>ورود خودکار به تمام‌صفحه</strong><p>در شروع آزمون‌های تحت پایش</p></div><label class="switch"><input type="checkbox" data-action="toggle-autofs" ${localStorage.getItem("eg-autofullscreen") !== "false" ? "checked" : ""} /><span></span></label></div><div class="stack-sm" style="margin-top:12px">${["تصاویر دوربین فقط برای بررسی انسانی ذخیره می‌شوند و هرگز روی سرور تحلیل هویتی نمی‌شوند.", "رویدادهای مرورگر (تغییر تب، خروج از پنجره، خروج از تمام‌صفحه) با زمان سرور ثبت می‌شوند.", "امتیاز ریسک اثبات تقلب نیست و به‌تنهایی سبب رد یا قبولی نمی‌شود.", "داده‌های پایش طبق سیاست نگهداری سامانه به‌صورت خودکار حذف می‌شوند."].map((item) => `<p class="text-soft" style="font-size:10.5px;display:flex;gap:6px">${icon("checkCircle")}${esc(item)}</p>`).join("")}</div></section><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:8px">نشست</h3><p class="text-soft" style="margin-bottom:16px">از حساب خود در این دستگاه خارج شوید.</p><button class="btn btn-danger" data-action="logout">${icon("logout")} خروج از حساب</button></section></aside>
    </div>`;
    app.innerHTML = renderShell(content, "settings", "تنظیمات");
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => btn.classList.toggle("active", btn.dataset.themeChoice === theme));
    document.querySelectorAll("[data-density-choice]").forEach((btn) => btn.classList.toggle("active", btn.dataset.densityChoice === density));
  }

  function renderUsers() {
    if (state.user?.role !== "admin") {
      navigate("#/dashboard");
      return;
    }
    const content = `<div class="page-head"><div><h2>مدیریت کاربران</h2><p>حساب مدرس یا مدیر جدید ایجاد کنید.</p></div></div><div class="settings-grid"><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:18px">ایجاد کاربر</h3><form class="form-grid" data-form="create-user"><div class="field"><label for="user-name">نام و نام خانوادگی</label><input class="input" id="user-name" name="full_name" required /></div><div class="field"><label for="user-email">ایمیل</label><input class="input" id="user-email" name="email" type="email" required dir="ltr" /></div><div class="field"><label for="user-password">رمز عبور</label><input class="input" id="user-password" name="password" type="password" minlength="10" required /></div><div class="field"><label for="user-role">نقش</label><select class="select" id="user-role" name="role"><option value="instructor">مدرس</option><option value="admin">مدیر</option><option value="student">دانشجو</option></select></div><div class="field-error full" id="modal-error"></div><div class="full"><button class="btn btn-primary" type="submit">${icon("plus")} ایجاد کاربر</button></div></form></section><aside class="card card-pad"><h3 class="panel-title" style="margin-bottom:14px">نقش‌ها</h3><div class="stack"><div class="role-item"><span class="role-check">${icon("user")}</span><div><strong>دانشجو</strong><p>شرکت در آزمون و مشاهده نتایج مجاز</p></div></div><div class="role-item"><span class="role-check">${icon("book")}</span><div><strong>مدرس</strong><p>ساخت آزمون، تصحیح و پایش</p></div></div><div class="role-item"><span class="role-check">${icon("shield")}</span><div><strong>مدیر</strong><p>دسترسی کامل به سامانه</p></div></div></div></aside></div>`;
    app.innerHTML = renderShell(content, "users", "مدیریت کاربران");
  }

  function renderNotFound() {
    app.innerHTML = renderShell(emptyState("search", "صفحه پیدا نشد", "آدرس وارد شده معتبر نیست.", `<a class="btn btn-primary" href="#/dashboard">بازگشت به داشبورد</a>`), "dashboard", "صفحه پیدا نشد");
  }

  function demoExams() {
    return [
      { id: "demo-1", title: "آزمون میان‌ترم برنامه‌نویسی", description: "سوالات مبانی برنامه‌نویسی، ساختارهای کنترلی و الگوریتم‌ها.", duration_minutes: 45, max_attempts: 2, question_count: 12, total_points: 20, status: "published", monitoring_mode: "browser", is_open: true, attempts_used: 0 },
      { id: "demo-2", title: "آزمون نهایی هوش مصنوعی", description: "ارزیابی مفاهیم یادگیری ماشین و شبکه‌های عصبی.", duration_minutes: 60, max_attempts: 1, question_count: 18, total_points: 30, status: "published", monitoring_mode: "camera", is_open: true, attempts_used: 0 },
      { id: "demo-3", title: "کوییز پایگاه داده", description: "پرسش‌های کوتاه درباره مدل‌سازی داده و SQL.", duration_minutes: 20, max_attempts: 3, question_count: 8, total_points: 10, status: "draft", monitoring_mode: "off", is_open: false, attempts_used: 0 },
      { id: "demo-4", title: "آزمون اخلاق حرفه‌ای", description: "مطالعه موردی مسئولیت اجتماعی و اخلاق مهندسی.", duration_minutes: 30, max_attempts: 1, question_count: 10, total_points: 15, status: "archived", monitoring_mode: "browser", is_open: false, attempts_used: 0 },
    ];
  }

  function renderDemo() {
    state.demo = true;
    state.user = { full_name: "سارا احمدی", email: "demo@examguard.ir", role: "instructor" };
    renderDemoDashboard();
  }

  function renderDemoDashboard() {
    const exams = demoExams();
    const content = `<div class="page-head"><div><h2>سلام سارا 👋</h2><p>این پیش‌نمایشی از تجربه مدرس در آزمون‌گارد است.</p></div><button class="btn btn-primary" data-action="demo-toast">${icon("plus")} آزمون جدید</button></div><section class="stats-grid">${statCard({ label: "کل آزمون‌ها", value: "۴", iconName: "book", color: "primary" })}${statCard({ label: "منتشرشده", value: "۲", iconName: "checkCircle", color: "success" })}${statCard({ label: "شرکت‌کننده فعال", value: "۳۴۸", iconName: "users", color: "info" })}${statCard({ label: "نیازمند تصحیح", value: "۱۲", iconName: "edit", color: "warning" })}</section><div class="dashboard-grid"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">آزمون‌های اخیر</h3><p class="panel-subtitle">مدیریت و انتشار آزمون‌ها</p></div><a class="btn btn-ghost btn-sm" href="#/demo">مشاهده همه ${icon("arrowLeft")}</a></div><div class="exam-grid">${exams.slice(0, 4).map((e) => examCard(e, "instructor")).join("")}</div></section><aside class="dashboard-side"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">وضعیت آزمون‌ها</h3><p class="panel-subtitle">توزیع آزمون‌ها</p></div></div><div class="chart-bars"><div class="chart-col"><b>۲</b><i class="chart-bar" style="height:66%"></i><span>منتشرشده</span></div><div class="chart-col"><b>۱</b><i class="chart-bar" style="height:34%"></i><span>پیش‌نویس</span></div><div class="chart-col"><b>۱</b><i class="chart-bar" style="height:34%"></i><span>بایگانی</span></div></div></section><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:14px">دسترسی سریع</h3><div class="quick-actions"><button class="quick-action" data-action="demo-toast">${icon("plus")} آزمون جدید</button><a class="quick-action" href="#/monitor/demo">${icon("activity")} پایش زنده</a><a class="quick-action" href="#/reports">${icon("chart")} گزارش‌ها</a><a class="quick-action" href="#/demo">${icon("book")} آزمون‌ها</a></div></section></aside></div>`;
    app.innerHTML = renderShell(content, "dashboard", "داشبورد", "پیش‌نمایش تجربه مدرس");
  }

  function renderDemoExams() {
    const content = `<div class="page-head"><div><h2>آزمون‌ها</h2><p>فهرست نمایشی آزمون‌ها و وضعیت انتشار</p></div><button class="btn btn-primary" data-action="demo-toast">${icon("plus")} آزمون جدید</button></div><div class="exam-grid">${demoExams().map((e) => examCard(e, "instructor")).join("")}</div>`;
    app.innerHTML = renderShell(content, "exams", "آزمون‌ها", "حالت نمایشی");
  }

  function renderDemoExamDetail(id) {
    const exam = demoExams().find((e) => e.id === id) || demoExams()[0];
    const content = `<div class="page-head"><div><div class="row" style="margin-bottom:8px">${statusBadge(exam.status)}${badge("پایش فعال", "badge-info")}</div><h2>${esc(exam.title)}</h2><p>${esc(exam.description)}</p></div><a class="btn" href="#/demo">${icon("arrowRight")} بازگشت</a></div><section class="card card-pad stack-lg"><div class="row wrap">${badge(`${num(exam.duration_minutes)} دقیقه`, "badge-info")}${badge(`${num(exam.question_count)} سوال`, "badge-neutral")}${badge(`${num(exam.total_points)} نمره`, "badge-neutral")}</div><p class="text-soft">این صفحه نمای نمایشی از جزئیات آزمون است. در نسخه متصل به سرور، می‌توانید سوالات، شرکت‌کنندگان و نتایج را مدیریت کنید.</p><div class="row"><button class="btn btn-primary" data-action="demo-toast">${icon("plus")} افزودن سوال</button><a class="btn btn-soft" href="#/monitor/demo">${icon("activity")} پایش زنده</a></div></section>`;
    app.innerHTML = renderShell(content, "exams", exam.title, "حالت نمایشی");
  }

  function renderDemoMonitor() {
    const participants = [
      { student_name: "علی رضایی", student_email: "ali@example.com", connection: "online", camera: "ok", risk: { level: "low", score: 12 }, counts: { high: 0, medium: 1, low: 2 } },
      { student_name: "مریم کریمی", student_email: "maryam@example.com", connection: "online", camera: "ok", risk: { level: "medium", score: 34 }, counts: { high: 0, medium: 3, low: 1 } },
      { student_name: "رضا محمدی", student_email: "reza@example.com", connection: "offline", camera: "unknown", risk: { level: "high", score: 68 }, counts: { high: 2, medium: 2, low: 0 } },
    ];
    const content = `<div class="page-head"><div><div class="row" style="margin-bottom:8px">${badge("زنده", "badge-success badge-live")}<span class="muted">داده‌های نمایشی</span></div><h2>پایش آزمون میان‌ترم</h2><p>وضعیت شرکت‌کنندگان و رویدادهای اخیر</p></div><a class="btn" href="#/demo">${icon("arrowRight")} بازگشت</a></div><section class="stats-grid">${statCard({ label: "شرکت‌کنندگان", value: "۳", iconName: "users", color: "primary" })}${statCard({ label: "آنلاین", value: "۲", iconName: "wifi", color: "success" })}${statCard({ label: "ریسک زیاد", value: "۱", iconName: "alert", color: "danger" })}${statCard({ label: "رویدادهای اخیر", value: "۶", iconName: "activity", color: "info" })}</section><div class="monitor-grid"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">شرکت‌کنندگان</h3><p class="panel-subtitle">وضعیت اتصال، دوربین و ریسک</p></div></div>${participants.map((p) => `<div class="participant-row"><div class="participant-person"><span class="avatar">${esc(initials(p.student_name))}</span><div><strong>${esc(p.student_name)}</strong><small>${esc(p.student_email)}</small></div></div><div><span class="status-dot ${p.connection}">${p.connection === "online" ? "آنلاین" : "آفلاین"}</span></div><div class="participant-camera"><span class="status-dot ${p.camera === "ok" ? "online" : "warning"}">${esc(p.camera)}</span></div><div><span class="muted">${num(Object.values(p.counts).reduce((a, b) => a + b, 0))} رویداد</span></div><div class="participant-risk">${riskBadge(p.risk.level)}</div><button class="btn btn-ghost btn-sm" data-action="demo-toast">${icon("arrowLeft")}</button></div>`).join("")}</section><aside class="card card-pad"><h3 class="panel-title" style="margin-bottom:14px">رویدادهای اخیر</h3><div class="event-feed"><div class="event-item"><span class="event-item-icon high">${icon("alert")}</span><div class="event-item-copy"><strong>تشخیص چند چهره</strong><p>رضا محمدی · face</p></div><time>۲ دقیقه پیش</time></div><div class="event-item"><span class="event-item-icon medium">${icon("eye")}</span><div class="event-item-copy"><strong>تغییر تب</strong><p>مریم کریمی · browser</p></div><time>۴ دقیقه پیش</time></div><div class="event-item"><span class="event-item-icon low">${icon("activity")}</span><div class="event-item-copy"><strong>خروج چهره از کادر</strong><p>علی رضایی · face</p></div><time>۶ دقیقه پیش</time></div></div></aside></div>`;
    app.innerHTML = renderShell(content, "monitor", "پایش زنده", "حالت نمایشی");
  }

  function renderDemoReports() {
    const content = `<div class="page-head"><div><h2>گزارش‌ها</h2><p>نمای نمایشی گزارش شرکت‌کنندگان</p></div></div><div class="stack"><section class="card card-pad"><div class="panel-head"><div><h3 class="panel-title">آزمون میان‌ترم برنامه‌نویسی</h3><p class="panel-subtitle">۳ شرکت‌کننده</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>دانشجو</th><th>وضعیت</th><th>ریسک</th><th>گزارش</th></tr></thead><tbody><tr><td><strong>علی رضایی</strong></td><td>${badge("در حال انجام", "badge-primary")}</td><td>${riskBadge("low")}</td><td><a class="btn btn-soft btn-sm" href="#/report/demo">مشاهده ${icon("arrowLeft")}</a></td></tr><tr><td><strong>مریم کریمی</strong></td><td>${badge("ثبت‌شده", "badge-success")}</td><td>${riskBadge("medium")}</td><td><a class="btn btn-soft btn-sm" href="#/report/demo">مشاهده ${icon("arrowLeft")}</a></td></tr><tr><td><strong>رضا محمدی</strong></td><td>${badge("ثبت‌شده", "badge-success")}</td><td>${riskBadge("high")}</td><td><a class="btn btn-soft btn-sm" href="#/report/demo">مشاهده ${icon("arrowLeft")}</a></td></tr></tbody></table></div></section></div>`;
    app.innerHTML = renderShell(content, "reports", "گزارش‌ها", "حالت نمایشی");
  }

  function renderDemoReport() {
    const content = `<div class="page-head"><div><h2>گزارش مریم کریمی</h2><p>آزمون میان‌ترم برنامه‌نویسی · داده نمایشی</p></div><a class="btn" href="#/reports">${icon("arrowRight")} بازگشت</a></div><section class="risk-summary" style="margin-bottom:22px"><div class="risk-gauge" style="--risk-score:34;--risk-color:var(--warning)"><div class="risk-gauge-copy"><strong>۳۴</strong><small>امتیاز ریسک</small></div></div><div><div class="row" style="margin-bottom:10px">${riskBadge("medium")}${badge("برای بررسی انسانی", "badge-neutral")}</div><h3 style="font-size:17px;margin-bottom:8px">چند سیگنال متوسط ثبت شده است.</h3><p class="text-soft">این امتیاز فقط برای اولویت‌بندی بررسی انسانی است و اثبات تقلب نیست.</p></div></section><div class="dashboard-grid"><section class="card card-pad"><h3 class="panel-title" style="margin-bottom:18px">تایم‌لاین یکپارچه</h3><div class="timeline"><div class="timeline-item"><span class="timeline-marker">${icon("clock")}</span><div class="timeline-content"><strong>شروع آزمون</strong><time>۱۰:۰۰</time></div></div><div class="timeline-item"><span class="timeline-marker">${icon("eye")}</span><div class="timeline-content"><strong>تغییر تب</strong><p>medium · browser</p><time>۱۰:۱۲</time></div></div><div class="timeline-item"><span class="timeline-marker">${icon("edit")}</span><div class="timeline-content"><strong>پاسخ سوال ۳</strong><time>۱۰:۱۴</time></div></div><div class="timeline-item"><span class="timeline-marker">${icon("check")}</span><div class="timeline-content"><strong>بررسی رویداد</strong><p>needs_review</p><time>۱۰:۳۰</time></div></div></div></section><aside class="card card-pad"><h3 class="panel-title" style="margin-bottom:14px">یادداشت جدید</h3><div class="stack"><textarea class="textarea" placeholder="یادداشت شما..."></textarea><button class="btn btn-primary" data-action="demo-toast">${icon("plus")} افزودن یادداشت</button></div></aside></div>`;
    app.innerHTML = renderShell(content, "reports", "گزارش شرکت‌کننده", "حالت نمایشی");
  }

  async function handleSubmit(form) {
    const type = form.dataset.form;
    const data = Object.fromEntries(new FormData(form).entries());
    if (data.email) data.email = String(data.email).trim().toLowerCase();
    if (data.full_name) data.full_name = String(data.full_name).trim();
    const errorEl = form.querySelector(".field-error");
    if (errorEl) errorEl.textContent = "";
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;

    try {
      if (type === "login") {
        const tokens = await api("/auth/token/", { method: "POST", body: JSON.stringify(data), auth: false });
        setTokens(tokens.access, tokens.refresh);
        state.user = await api("/me/");
        state.demo = false;
        toast("خوش آمدید!", "success", "ورود موفق");
        const destination = state.returnTo || "#/dashboard";
        state.returnTo = null;
        navigate(destination);
      } else if (type === "register") {
        await api("/auth/register/", { method: "POST", body: JSON.stringify(data), auth: false });
        const tokens = await api("/auth/token/", { method: "POST", body: JSON.stringify({ email: data.email, password: data.password }), auth: false });
        setTokens(tokens.access, tokens.refresh);
        state.user = await api("/me/");
        state.demo = false;
        toast("حساب شما با موفقیت ساخته شد.", "success", "خوش آمدید");
        const destination = state.returnTo || "#/dashboard";
        state.returnTo = null;
        navigate(destination);
      } else if (type === "create-exam") {
        if (data.audio_monitoring) data.audio_monitoring = true;
        else delete data.audio_monitoring;
        if (!data.starts_at) delete data.starts_at;
        if (!data.ends_at) delete data.ends_at;
        if (data.access_code !== undefined) data.access_code = String(data.access_code).trim();
        const exam = await api("/exams/", { method: "POST", body: JSON.stringify(data) });
        closeModal();
        toast("آزمون جدید ساخته شد.", "success", "موفق");
        navigate(`#/exams/${exam.id}`);
      } else if (type === "question") {
        const payload = { type: data.type, text: data.text, points: data.points };
        if (data.type === "mcq") {
          const choices = (data.choices || "").split("\n").map((c) => c.trim()).filter(Boolean);
          if (choices.length < 2) throw new Error("حداقل دو گزینه وارد کنید.");
          payload.choices = choices.map((text, i) => ({ text, is_correct: i === 0 }));
        } else if (data.type === "true_false") {
          payload.tf_answer = data.tf_answer === "true";
        } else if (data.type === "short") {
          payload.accepted_answers = (data.accepted_answers || "").split("\n").map((a) => a.trim()).filter(Boolean);
          if (!payload.accepted_answers.length) throw new Error("حداقل یک پاسخ پذیرفته‌شده وارد کنید.");
        }
        await api(`/exams/${form.dataset.id}/questions/`, { method: "POST", body: JSON.stringify(payload) });
        closeModal();
        toast("سوال به آزمون اضافه شد.", "success", "موفق");
        render();
      } else if (type === "start-exam") {
        await startExamRequest(form.dataset.id, String(data.access_code || "").trim());
      } else if (type === "profile") {
        state.user = await api("/me/", { method: "PATCH", body: JSON.stringify({ full_name: data.full_name }) });
        toast("اطلاعات حساب به‌روزرسانی شد.");
        render();
      } else if (type === "annotation") {
        await api(`/attempts/${form.dataset.id}/annotations/`, { method: "POST", body: JSON.stringify({ text: data.text }) });
        form.reset();
        toast("یادداشت به گزارش اضافه شد.");
        render();
      } else if (type === "review-event") {
        await api(`/monitoring/events/${form.dataset.id}/review/`, { method: "PATCH", body: JSON.stringify({ status: data.status, note: data.note || "" }) });
        closeModal();
        toast("وضعیت رویداد به‌روزرسانی شد.");
        render();
      } else if (type === "create-user") {
        await api("/admin/users/", { method: "POST", body: JSON.stringify(data) });
        form.reset();
        toast("کاربر جدید ایجاد شد.");
      }
    } catch (error) {
      if (errorEl) errorEl.textContent = error.message;
      else toast(error.message, "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  async function handleClick(event) {
    const el = event.target.closest("[data-action]");
    if (!el) return;
    const action = el.dataset.action;

    if (action === "theme-toggle") cycleTheme();
    else if (action === "toggle-sidebar") document.body.classList.toggle("sidebar-open");
    else if (action === "close-modal") {
      if (el.classList.contains("modal-backdrop") && event.target !== el) return;
      closeModal();
    }
    else if (action === "scroll-to") {
      event.preventDefault();
      document.getElementById(el.dataset.target)?.scrollIntoView({ behavior: "smooth" });
    }
    else if (action === "reload") render();
    else if (action === "logout") {
      clearTokens();
      state.user = null;
      state.demo = false;
      toast("از حساب خارج شدید.", "success", "خروج");
      navigate("#/");
    } else if (action === "create-exam") {
      if (state.demo) toast("این دکمه در نسخه نمایشی غیرفعال است.", "warning");
      else openCreateExamModal();
    } else if (action === "start-exam") {
      requestStartExam(el);
    } else if (action === "share-exam") {
      openShareExamModal(el);
    } else if (action === "copy-text") {
      copyText(el.dataset.copyTarget, el);
    } else if (action === "rotate-access-code") {
      openModal({
        title: "تولید کد دسترسی جدید",
        subtitle: "کد قبلی بلافاصله از کار می‌افتد.",
        body: `<div class="inline-alert warning">${icon("alert")} دانشجویانی که کد قبلی را دارند باید کد جدید را دریافت کنند. لینک اشتراک‌گذاری تغییر نمی‌کند.</div>`,
        footer: `<button class="btn" data-action="close-modal">انصراف</button><button class="btn btn-primary" data-action="confirm-rotate-access-code" data-id="${el.dataset.id}">${icon("refresh")} تولید کد جدید</button>`,
      });
    } else if (action === "confirm-rotate-access-code") {
      el.disabled = true;
      try {
        const exam = await api(`/exams/${el.dataset.id}/rotate-access-code/`, { method: "POST", body: JSON.stringify({}) });
        toast("کد دسترسی جدید تولید شد.", "success", "دسترسی");
        closeModal();
        state.exams = state.exams.map((item) => item.id === exam.id ? exam : item);
        render();
      } catch (error) {
        el.disabled = false;
        toast(error.message, "error");
      }
    } else if (action === "filter-exams") {
      document.querySelectorAll(".filter-tab").forEach((btn) => btn.classList.toggle("active", btn === el));
      const grid = document.getElementById("exam-grid");
      if (grid) {
        const cards = [...grid.querySelectorAll("[data-exam-card]")];
        cards.forEach((card) => { card.hidden = false; });
        if (!cards.length) grid.innerHTML = "";
      }
      filterExamCards();
    } else if (action === "exam-tab") {
      document.querySelectorAll(".tab").forEach((btn) => btn.classList.toggle("active", btn === el));
      document.querySelectorAll("[data-tab-panel]").forEach((panel) => { panel.hidden = panel.dataset.tabPanel !== el.dataset.tab; });
    } else if (action === "add-question") {
      if (state.demo) toast("در نسخه نمایشی غیرفعال است.", "warning");
      else openQuestionModal(el.dataset.id);
    } else if (action === "publish-exam" || action === "archive-exam" || action === "publish-results") {
      const map = { "publish-exam": "publish", "archive-exam": "archive", "publish-results": "publish-results" };
      try {
        await api(`/exams/${el.dataset.id}/${map[action]}/`, { method: "POST", body: JSON.stringify({}) });
        toast("عملیات با موفقیت انجام شد.");
        render();
      } catch (error) { toast(error.message, "error"); }
    } else if (action === "navigate-question") {
      const index = Number(el.dataset.index);
      const attempt = state.currentAttempt;
      if (!attempt || index < 0 || index >= attempt.questions.length) return;
      state.questionIndex = index;
      renderRunner(attempt);
    } else if (action === "select-choice") {
      document.querySelectorAll(".choice").forEach((choice) => {
        const selected = choice === el;
        choice.classList.toggle("selected", selected);
        const marker = choice.querySelector(".choice-marker");
        if (marker) marker.innerHTML = selected ? icon("check") : num([...choice.parentElement.children].indexOf(choice) + 1);
      });
      saveCurrentAnswer({ selected_choice: el.dataset.choice });
    } else if (action === "select-bool") {
      document.querySelectorAll(".choice").forEach((choice) => {
        const selected = choice === el;
        choice.classList.toggle("selected", selected);
        const marker = choice.querySelector(".choice-marker");
        if (marker) marker.innerHTML = selected ? icon("check") : (choice.dataset.value === "true" ? "۱" : "۲");
      });
      saveCurrentAnswer({ bool_value: el.dataset.value === "true" });
    } else if (action === "submit-attempt") {
      openModal({
        title: "پایان آزمون",
        subtitle: "پس از ثبت، امکان تغییر پاسخ‌ها وجود ندارد.",
        body: `<div class="row" style="align-items:flex-start">${icon("alert")}<p class="text-soft">آیا از پایان آزمون و ثبت پاسخ‌ها مطمئن هستید؟</p></div>`,
        footer: `<button class="btn" data-action="close-modal">ادامه آزمون</button><button class="btn btn-primary" data-action="confirm-submit">${icon("check")} ثبت و پایان</button>`,
      });
    } else if (action === "confirm-submit") {
      el.disabled = true;
      try {
        const attempt = await api(`/attempts/${state.currentAttempt.id}/submit/`, { method: "POST", body: JSON.stringify({}) });
        closeModal();
        toast("آزمون با موفقیت ثبت شد.", "success", "پایان آزمون");
        renderAttemptResult(attempt);
      } catch (error) {
        el.disabled = false;
        toast(error.message, "error");
      }
    } else if (action === "live-watch" || action === "watch-live") {
      const attemptId = target.dataset.attempt;
      const name = target.dataset.name || "شرکت‌کننده";
      if (attemptId) watchLive(attemptId, name, target.dataset.exam || state.monitorExamId);
    } else if (action === "close-live-watch") {
      closeLiveWatch();
    } else if (action === "cal-prev") {
      await calendarShift(-1);
    } else if (action === "cal-next") {
      await calendarShift(1);
    } else if (action === "cal-today") {
      await calendarToday();
    } else if (action === "cal-select") {
      await calendarSelect(target.dataset.day);
    } else if (action === "stats-range") {
      state.statsDays = Number(target.dataset.days) || 30;
      await renderStatistics();
    } else if (action === "proctor-expand") {
      toggleProctorExpand();
    } else if (action === "proctor-reconnect") {
      await window.ExamGuardProctor?.restartCamera?.();
      toast("تلاش برای اتصال دوبارهٔ دوربین…", "info", "دوربین");
    } else if (action === "presence-resume") {
      await handlePresenceResume();
    } else if (action === "open-snapshot") {
      openModal({
        title: `تصویر پایش · ${el.dataset.name || "شرکت‌کننده"}`,
        subtitle: "این تصویر فقط برای بررسی انسانی است و به‌تنهایی اثبات تقلب نیست.",
        size: "modal-lg",
        body: `<div style="border:1px solid var(--border-strong);border-radius:var(--radius-md);overflow:hidden;background:#05070f"><img src="/api/v1/snapshots/${el.dataset.id}/image/" alt="تصویر پایش" style="width:100%" /></div>`,
        footer: `<button class="btn btn-primary" data-action="close-modal">بستن</button>`,
      });
    } else if (action === "proctor-fullscreen") {
      const proctor = window.ExamGuardProctor;
      if (document.fullscreenElement) proctor?.exitFullscreen?.();
      else proctor?.requestFullscreen?.();
    } else if (action === "proctor-snapshot") {
      el.disabled = true;
      const result = await window.ExamGuardProctor?.captureSnapshot("request");
      el.disabled = false;
      toast(result ? "تصویر ثبت و برای بررسی ذخیره شد." : "ثبت تصویر ممکن نشد؛ وضعیت دوربین را بررسی کنید.", result ? "success" : "warning", "پایش");
    } else if (action === "request-snapshot") {
      el.disabled = true;
      try {
        const result = await api(`/exams/${el.dataset.exam}/request-snapshot/`, { method: "POST", body: JSON.stringify({ attempt_id: el.dataset.attempt }) });
        toast(result.detail, result.delivered ? "success" : "warning", "درخواست تصویر");
      } catch (error) {
        toast(error.message, "error");
      } finally {
        el.disabled = false;
      }
    } else if (action === "refresh-monitor") render();
    else if (action === "set-theme") applyTheme(el.dataset.themeChoice);
    else if (action === "set-density") setDensity(el.dataset.densityChoice);
    else if (action === "review-event") {
      openModal({
        title: "بررسی رویداد",
        subtitle: "تصمیم شما در گزارش ثبت می‌شود.",
        body: `<form id="review-form" data-form="review-event" data-id="${el.dataset.id}" class="stack"><div class="field"><label for="review-status">وضعیت</label><select class="select" id="review-status" name="status"><option value="needs_review">نیازمند بررسی بیشتر</option><option value="confirmed_concern">نگرانی تأیید شد</option><option value="false_positive">هشدار نادرست</option><option value="dismissed">رد شد</option></select></div><div class="field"><label for="review-note">یادداشت (اختیاری)</label><textarea class="textarea" id="review-note" name="note" maxlength="1000"></textarea></div><div class="field-error" id="modal-error"></div></form>`,
        footer: `<button class="btn" data-action="close-modal">انصراف</button><button class="btn btn-primary" type="submit" form="review-form">${icon("save")} ثبت بررسی</button>`,
      });
    } else if (action === "demo-toast") {
      toast("این صفحه پیش‌نمایش است؛ برای اقدام واقعی وارد حساب شوید.", "warning", "حالت نمایشی");
    }
  }

  function handleInput(event) {
    const el = event.target;
    if (el.dataset.input === "exam-search") filterExamCards();
    else if (el.dataset.input === "question-type") updateQuestionFields();
    else if (el.dataset.input === "answer-text") {
      clearTimeout(state.saveTimer);
      state.saveTimer = setTimeout(() => saveCurrentAnswer({ text_value: el.value }), 650);
    }
  }

  function handleChange(event) {
    const el = event.target;
    if (el.dataset.action === "toggle-motion") setReducedMotion(el.checked);
    else if (el.dataset.action === "toggle-preview") localStorage.setItem("eg-camera-preview", String(el.checked));
    else if (el.dataset.action === "toggle-autofs") localStorage.setItem("eg-autofullscreen", String(el.checked));
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {
      closeModal();
      document.body.classList.remove("sidebar-open");
    }
    if (event.key === "Tab" && modalRoot.innerHTML) {
      const focusable = [...modalRoot.querySelectorAll('button, input, select, textarea, a[href]')].filter((el) => !el.disabled && el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }

  async function boot() {
    applyTheme();
    document.addEventListener("click", handleClick);
    document.addEventListener("submit", (event) => {
      const form = event.target.closest("[data-form]");
      if (!form) return;
      event.preventDefault();
      handleSubmit(form);
    });
    document.addEventListener("input", handleInput);
    document.addEventListener("change", handleChange);
    document.addEventListener("keydown", handleKeydown);
    window.addEventListener("hashchange", render);
    window.addEventListener("beforeunload", (event) => {
      if (state.currentAttempt?.status === "in_progress" && state.route.name === "attempts") {
        event.preventDefault();
        event.returnValue = "";
      }
    });

    const { access } = getTokens();
    if (access) {
      try { state.user = await api("/me/"); }
      catch (_) { clearTokens(); }
    }
    await render();
  }

  boot();
})();
