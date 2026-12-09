import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Badge, Btn, Card, ErrorNote, inputCls } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api, errorMessage } from "../../services/api";
import type { ReportItem, Report, Severity } from "../../types";
import { formatDate, formatNumber } from "../../utils/format";

const sevTone = (s: Severity) => (s === "high" ? "red" : s === "medium" ? "amber" : s === "low" ? "slate" : "green");
const REVIEW: string[] = ["confirmed_concern", "false_positive", "needs_review", "dismissed"];

export default function AttemptReport() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["report", id], queryFn: () => api.get<Report>(`/attempts/${id}/report/`) });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [annotation, setAnnotation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["report", id] });
  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try { await fn(); await refresh(); } catch (e) { setError(errorMessage(e)); }
  }
  const review = (eventId: string, status: string) => run(() => api.patch(`/monitoring/events/${eventId}/review/`, { status, note: notes[eventId] ?? "" }));
  const annotate = (event?: string) => run(async () => { await api.post(`/attempts/${id}/annotations/`, { text: annotation, event: event ?? null }); setAnnotation(""); });

  if (!data) return <p className="text-slate-500">{fa.common.loading}</p>;
  const r = data.risk;
  const label = (i: ReportItem) => (i.kind === "event" ? fa.mon.events[i.event_type] ?? i.event_type : "");

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{fa.report.title}: {data.attempt.student_name}</h1>
        <Link className="text-sm underline" to="/instructor">{fa.common.back}</Link>
      </div>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{data.disclaimer}</p>

      <Card className="space-y-3 text-sm">
        <h2 className="font-bold">{fa.risk.title}</h2>
        {!r ? <p className="text-slate-500">{fa.mon.noEvents}</p> : (
          <>
            <div className="flex items-center gap-3">
              <Badge tone={r.level === "high" ? "red" : r.level === "medium" ? "amber" : "green"}>{fa.risk.level[r.level]}</Badge>
              <span>{fa.risk.score}: {formatNumber(r.score)} / ۱۰۰</span>
              <span className="text-xs text-slate-500">{fa.risk.thresholds}: {formatNumber(r.thresholds.medium)} / {formatNumber(r.thresholds.high)}</span>
            </div>
            <p>{r.summary}</p>
            <table className="w-full text-start">
              <thead className="text-slate-500"><tr><th className="py-1 text-start">{fa.risk.contributions}</th><th className="text-start">{fa.risk.incidents}</th><th className="text-start">{fa.risk.points}</th></tr></thead>
              <tbody>{r.contributions.map((c) => (
                <tr key={c.type} className="border-t border-slate-100">
                  <td className="py-1">{c.label}{c.pattern_bonus > 0 && <Badge tone="amber">{fa.risk.pattern}</Badge>}</td><td>{formatNumber(c.incidents)}</td><td>{formatNumber(c.points)}</td>
                </tr>))}</tbody>
            </table>
            <p className="text-xs text-slate-500">{fa.risk.merged}: {formatNumber(r.correlated_events_merged)} · {fa.risk.excluded}: {formatNumber(r.excluded_by_review)}</p>
          </>
        )}
      </Card>

      <Card className="space-y-4 text-sm">
        <ErrorNote message={error} />
        <ol className="space-y-3">
          {data.items.map((i, idx) => (
            <li key={idx} className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{formatDate(i.at)}</p>
              {i.kind === "marker" && <p className="font-medium">{fa.report.markers[i.label] ?? i.label}</p>}
              {i.kind === "answer" && <p>{fa.report.answer} {i.question_number ? formatNumber(i.question_number) : ""}{i.changes > 0 && ` · ${formatNumber(i.changes)} ${fa.report.changes}`}</p>}
              {i.kind === "annotation" && <p>📝 <b>{i.author}:</b> {i.text}</p>}
              {i.kind === "review" && <p>⚖ {fa.report.reviewed}: {fa.report.rev[i.old]} ← {fa.report.rev[i.new]} <span className="text-slate-500">({i.reviewer}){i.note && ` — ${i.note}`}</span></p>}
              {i.kind === "event" && (
                <div className="space-y-2">
                  <p className="flex flex-wrap items-center gap-2">
                    <Badge tone={sevTone(i.severity)}>{fa.mon.sev[i.severity]}</Badge><b>{label(i)}</b>
                    <span className="text-xs text-slate-500">{fa.report.confidence} {formatNumber(Math.round(i.confidence * 100))}٪ · {fa.report.sources[i.source_module] ?? i.source_module}</span>
                    <Badge tone={i.review_status === "pending" ? "slate" : i.review_status === "false_positive" || i.review_status === "dismissed" ? "green" : "amber"}>{fa.report.rev[i.review_status]}</Badge>
                  </p>
                  {i.severity !== "info" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input className={`${inputCls} max-w-xs`} placeholder={fa.report.reviewNote} value={notes[i.id] ?? ""} onChange={(e) => setNotes({ ...notes, [i.id]: e.target.value })} />
                      {REVIEW.map((s) => <Btn key={s} variant="ghost" disabled={i.review_status === s} onClick={() => review(i.id, s)}>{fa.report.rev[s]}</Btn>)}
                      <button className="text-xs text-brand-700 underline" onClick={() => setOpen(open === i.id ? null : i.id)}>{fa.report.details}</button>
                    </div>
                  )}
                  {open === i.id && <pre dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(i.metadata, null, 2)}</pre>}
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="flex gap-2 pt-2">
          <input className={inputCls} placeholder={fa.report.noteHolder} value={annotation} onChange={(e) => setAnnotation(e.target.value)} />
          <Btn onClick={() => annotate()} disabled={!annotation.trim()}>{fa.report.addNote}</Btn>
        </div>
      </Card>
    </>
  );
}
