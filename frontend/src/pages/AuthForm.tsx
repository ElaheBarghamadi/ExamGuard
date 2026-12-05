import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { fa } from "../i18n/fa";
import { api, ApiError } from "../services/api";
import { useAuth } from "../stores/auth";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const loadMe = useAuth((s) => s.loadMe);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "register") await api.register(email, fullName, password);
      await api.login(email, password);
      await loadMe();
      navigate("/");
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? fa.errors.badCredentials : fa.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand-600";
  return (
    <main className="mx-auto mt-24 max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
      <h1 className="mb-6 text-2xl font-bold">{mode === "login" ? fa.login : fa.register}</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        {mode === "register" && (
          <label className="block text-sm">
            {fa.fullName}
            <input className={field} value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </label>
        )}
        <label className="block text-sm">
          {fa.email}
          <input className={`${field} text-left`} dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block text-sm">
          {fa.password}
          <input className={`${field} text-left`} dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-brand-600 py-2 font-medium text-white hover:bg-brand-700 disabled:opacity-60">
          {mode === "login" ? fa.login : fa.register}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-600">
        <Link className="text-brand-600" to={mode === "login" ? "/register" : "/login"}>
          {mode === "login" ? fa.register : fa.login}
        </Link>
      </p>
    </main>
  );
}
