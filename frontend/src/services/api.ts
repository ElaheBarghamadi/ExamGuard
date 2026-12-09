import { fa } from "../i18n/fa";
import type { Me as MeT } from "../types/me";

export type Me = MeT;

export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(`API error ${status}`);
  }
  get code(): string | undefined {
    const b = this.body as { code?: string } | null;
    return b?.code;
  }
}

const ACCESS = "eg_access";
const REFRESH = "eg_refresh";

export const tokenStore = {
  get: () => sessionStorage.getItem(ACCESS),
  getRefresh: () => sessionStorage.getItem(REFRESH),
  set: (access: string, refresh?: string) => {
    sessionStorage.setItem(ACCESS, access);
    if (refresh) sessionStorage.setItem(REFRESH, refresh);
  },
  clear: () => {
    sessionStorage.removeItem(ACCESS);
    sessionStorage.removeItem(REFRESH);
  },
};

let refreshing: Promise<boolean> | null = null;

/** Exchanges the refresh token for a new access token; concurrent callers share one request. */
function refreshAccess(): Promise<boolean> {
  const rt = tokenStore.getRefresh();
  if (!rt) return Promise.resolve(false);
  refreshing ??= (async () => {
    try {
      const res = await fetch("/api/v1/auth/token/refresh/", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh: rt }),
      });
      if (!res.ok) return false;
      const b = (await res.json()) as { access: string; refresh?: string };
      tokenStore.set(b.access, b.refresh);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/api/v1${path}`, { ...init, headers });
  if (res.status === 401 && !retried && !path.startsWith("/auth/") && token) {
    if (await refreshAccess()) return request<T>(path, init, true);
    tokenStore.clear();
    window.dispatchEvent(new Event("eg:auth-lost"));
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

const withBody = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError && err.body && typeof err.body === "object") {
    const b = err.body as Record<string, unknown>;
    if (typeof b.detail === "string") return b.detail;
    const first = Object.values(b)[0];
    if (Array.isArray(first) && typeof first[0] === "string") return first[0];
    if (typeof first === "string") return first;
  }
  return fa.errors.generic;
}

export const api = {
  login: async (email: string, password: string) => {
    const r = await request<{ access: string; refresh: string }>("/auth/token/", withBody("POST", { email, password }));
    tokenStore.set(r.access, r.refresh);
  },
  register: (email: string, full_name: string, password: string) =>
    request("/auth/register/", withBody("POST", { email, full_name, password })),
  me: () => request<Me>("/me/"),
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, withBody("POST", body)),
  put: <T>(path: string, body?: unknown) => request<T>(path, withBody("PUT", body)),
  patch: <T>(path: string, body?: unknown) => request<T>(path, withBody("PATCH", body)),
  del: (path: string) => request<null>(path, { method: "DELETE" }),
};
