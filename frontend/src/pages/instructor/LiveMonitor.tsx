import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Badge, Card, inputCls } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api } from "../../services/api";
import type { MonEvent, Participant, RiskLevel, Severity } from "../../types";
import { formatDate, formatNumber } from "../../utils/format";

interface Snapshot { exam: { id: string; title: string; monitoring_mode: string }; participants: Participant[] }
type WsMsg =
  | { type: "event"; event: MonEvent }
  | { type: "risk"; risk: { attempt_id: string; score: number; level: RiskLevel } }
  | { type: "status"; status: { attempt_id: string; camera: string; microphone: string; connection: Participant["connection"]; last_seen: number | null } };

const STALE_MS = 35000;
const tone = (s: Severity) => (s === "high" ? "red" : s === "medium" ? "amber" : s === "low" ? "slate" : "green");

export default function LiveMonitor() {
  const { id } = useParams();
  const [title, setTitle] = useState("");
  const [rows, setRows] = useState<Record<string, Participant>>({});
  const [live, setLive] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "in_progress" | "attention">("all");
  const [sort, setSort] = useState<"recent" | "name" | "events">("recent");
  const [open, setOpen] = useState<string | null>(null);
  const known = useRef<Set<string>>(new Set());

  const loadSnapshot = useCallback(async () => {
    const s = await api.get<Snapshot>(`/exams/${id}/monitor/`);
    setTitle(s.exam.title);
    const t = Date.now();
    const map: Record<string, Participant> = {};
    s.participants.forEach((p) => { map[p.attempt_id] = { ...p, receivedAt: t }; });
    known.current = new Set(Object.keys(map));
    setRows(map);
  }, [id]);

  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(t); }, []);

  useEffect(() => {
    let ws: WebSocket | null = null, stopped = false, failures = 0, timer = 0;
    const schedule = () => {
      if (stopped) return;
      timer = window.setTimeout(() => void connect(), Math.min(30000, 1000 * 2 ** failures++) * (0.5 + Math.random() / 2));
    };
    const handle = (m: WsMsg) => {
      const t = Date.now();
      if (m.type === "event") {
        const e = m.event;
        if (!known.current.has(e.attempt_id)) { void loadSnapshot(); return; }
        setRows((r) => {
          const p = r[e.attempt_id];
          if (!p) return r;
          return { ...r, [e.attempt_id]: { ...p, receivedAt: t, counts: { ...p.counts, [e.severity]: p.counts[e.severity] + 1 }, recent_events: [e, ...p.recent_events].slice(0, 5) } };
        });
      } else if (m.type === "risk") {
        setRows((r) => (r[m.risk.attempt_id] ? { ...r, [m.risk.attempt_id]: { ...r[m.risk.attempt_id], risk: { score: m.risk.score, level: m.risk.level } } } : r));
      } else {
        const s = m.status;
        if (!known.current.has(s.attempt_id)) { void loadSnapshot(); return; }
        setRows((r) => (r[s.attempt_id] ? { ...r, [s.attempt_id]: { ...r[s.attempt_id], camera: s.camera, microphone: s.microphone, connection: s.connection, last_seen: s.last_seen, receivedAt: t } } : r));
      }
    };
    async function connect() {
      try {
        const { ticket } = await api.post<{ ticket: string }>(`/exams/${id}/monitor-ticket/`);
        if (stopped) return;
        ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/exams/${id}/monitor/?ticket=${encodeURIComponent(ticket)}`);
        ws.onopen = () => { failures = 0; setLive(true); void loadSnapshot(); }; // resync after every (re)connect
        ws.onmessage = (ev) => { try { handle(JSON.parse(ev.data) as WsMsg); } catch { /* ignore malformed */ } };
        ws.onclose = () => { setLive(false); schedule(); };
      } catch { schedule(); }
    }
    void connect();
    return () => { stopped = true; window.clearTimeout(timer); ws?.close(); };
  }, [id, loadSnapshot]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let items = Object.values(rows).filter((p) => !needle || p.student_name.toLowerCase().includes(needle) || p.student_email.toLowerCase().includes(needle));
    if (filter === "in_progress") items = items.filter((p) => p.status === "in_progress");
    if (filter === "attention") items = items.filter((p) => p.counts.high + p.counts.medium > 0);
    const last = (p: Participant) => p.recent_events[0] ? Date.parse(p.recent_events[0].occurred_at) : 0;
    const total = (p: Participant) => p.counts.high * 3 + p.counts.medium * 2 + p.counts.low;
    return items.sort((a, b) => (sort === "name" ? a.student_name.localeCompare(b.student_name, "fa") : sort === "events" ? total(b) - total(a) : last(b) - last(a)));
  }, [rows, q, filter, sort]);

  const conn = (p: Participant) => (p.status !== "in_progress" ? "unknown" : p.connection === "online" && now - (p.receivedAt ?? 0) > STALE_MS ? "offline" : p.connection);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{fa.mon.title}: {title}</h1>
        <div className="flex items-center gap-3 text-sm">
          <Badge tone={live ? "green" : "amber"}>{live ? fa.mon.live : fa.mon.reconnecting}</Badge>
          <Link className="underline" to={`/instructor/exams/${id}`}>{fa.common.back}</Link>
        </div>
      </div>
      <p className="text-xs text-slate-500">{fa.mon.note}</p>
      <div className="grid gap-3 md:grid-cols-3">
        <input className={inputCls} placeholder={fa.mon.search} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inputCls} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="all">{fa.mon.all}</option><option value="in_progress">{fa.status.in_progress}</option><option value="attention">{fa.mon.attention}</option>
        </select>
        <select className={inputCls} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="recent">{fa.mon.sortRecent}</option><option value="name">{fa.mon.sortName}</option><option value="events">{fa.mon.sortEvents}</option>
        </select>
      </div>
      {list.length === 0 && <Card><p className="text-sm text-slate-500">{fa.mon.noParticipants}</p></Card>}
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((p) => {
          const c = conn(p);
          return (
            <Card key={p.attempt_id} className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{p.student_name}</p>
                  <p className="text-xs text-slate-500"><span className="ltr-inline">{p.student_email}</span></p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge tone={p.status === "in_progress" ? "amber" : "slate"}>{fa.status[p.status]}</Badge>
                  {p.risk && <Badge tone={p.risk.level === "high" ? "red" : p.risk.level === "medium" ? "amber" : "green"}>{fa.risk.title}: {fa.risk.level[p.risk.level]} ({formatNumber(Math.round(p.risk.score))})</Badge>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge tone={p.camera === "ok" ? "green" : p.camera === "unknown" ? "slate" : "red"}>{fa.mon.cameraL}: {fa.mon[(p.camera in fa.mon ? p.camera : "unknown") as "ok"]}</Badge>
                <Badge>{fa.mon.micL}: {fa.mon.micOff}</Badge>
                <Badge tone={c === "online" ? "green" : c === "offline" ? "red" : "slate"}>{fa.mon.connL}: {fa.mon[c as "online"]}</Badge>
              </div>
              <div className="flex gap-2 text-xs">
                {(["high", "medium", "low"] as Severity[]).map((s) => <Badge key={s} tone={tone(s)}>{fa.mon.sev[s]}: {formatNumber(p.counts[s])}</Badge>)}
              </div>
              {p.recent_events.length === 0 ? <p className="text-slate-400">{fa.mon.noEvents}</p> : (
                <ul className="space-y-1">
                  {p.recent_events.slice(0, open === p.attempt_id ? 5 : 3).map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1">
                      <span><Badge tone={tone(e.severity)}>{fa.mon.sev[e.severity]}</Badge> {fa.mon.events[e.event_type] ?? e.event_type}</span>
                      <span className="text-xs text-slate-500">{formatDate(e.occurred_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {open === p.attempt_id && p.recent_events[0] && (
                <pre dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify({ confidence: p.recent_events[0].confidence, source: p.recent_events[0].source_module, metadata: p.recent_events[0].metadata }, null, 2)}</pre>
              )}
              <Link className="text-xs text-brand-700 underline" to={`/instructor/attempts/${p.attempt_id}/report`}>{fa.risk.report}</Link>
              {p.recent_events.length > 0 && <button className="text-xs text-brand-700 underline" onClick={() => setOpen(open === p.attempt_id ? null : p.attempt_id)}>{open === p.attempt_id ? fa.common.cancel : "جزئیات"}</button>}
            </Card>
          );
        })}
      </div>
    </>
  );
}
