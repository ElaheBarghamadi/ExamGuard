import { Link, Outlet } from "react-router-dom";

import { fa } from "../i18n/fa";
import { useAuth } from "../stores/auth";
import { Btn } from "./ui";

export default function Shell() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const home = user.role === "student" ? "/student" : "/instructor";
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to={home} className="text-lg font-bold text-brand-700">{fa.appName}</Link>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <span>{user.full_name} · {fa.role[user.role]}</span>
            <Btn variant="ghost" onClick={logout}>{fa.logout}</Btn>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8"><Outlet /></main>
    </div>
  );
}
