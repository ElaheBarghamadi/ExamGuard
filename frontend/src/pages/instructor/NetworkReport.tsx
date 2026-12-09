import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { Badge, Card } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api } from "../../services/api";
import type { NetworkReportData } from "../../types";
import { formatNumber } from "../../utils/format";

export default function NetworkReport() {
  const { id } = useParams();
  const { data } = useQuery({ queryKey: ["net", id], queryFn: () => api.get<NetworkReportData>(`/exams/${id}/network-report/`) });
  if (!data) return <p className="text-slate-500">{fa.common.loading}</p>;
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{fa.net.title}</h1>
        <Link className="text-sm underline" to={`/instructor/exams/${id}`}>{fa.common.back}</Link>
      </div>
      <Card className="space-y-2 text-sm">
        <h2 className="font-bold">{fa.net.limits}</h2>
        <ul className="list-disc space-y-1 ps-5 text-slate-700">{data.limitations.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="text-xs text-slate-500">{data.scope}</p>
      </Card>
      <Card className="space-y-3 text-sm">
        <h2 className="font-bold">{fa.net.groups}</h2>
        {data.groups.length === 0 && <p className="text-slate-500">{fa.net.none}</p>}
        {data.groups.map((g) => (
          <div key={g.ip_masked + g.members.map((m) => m.attempt_id).join()} className="space-y-1 rounded-xl bg-slate-50 p-3">
            <p className="flex flex-wrap items-center gap-2">
              <span className="ltr-inline font-mono">{g.ip_masked}</span>
              <Badge tone="amber">{fa.net.uncertainty}: {fa.net[g.uncertainty as "high"]}</Badge>
              <span className="text-xs text-slate-500">{fa.net.overlap}: {formatNumber(g.overlap_minutes)}</span>
            </p>
            <p>{g.members.map((m) => <Link key={m.attempt_id} className="me-3 text-brand-700 underline" to={`/instructor/attempts/${m.attempt_id}/report`}>{m.name}</Link>)}</p>
            <ul className="list-disc ps-5 text-xs text-slate-600">{g.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        ))}
      </Card>
      {data.ip_changes.length > 0 && (
        <Card className="space-y-2 text-sm">
          <h2 className="font-bold">{fa.net.changes}</h2>
          {data.ip_changes.map((c) => (
            <p key={c.attempt_id}><Link className="text-brand-700 underline" to={`/instructor/attempts/${c.attempt_id}/report`}>{c.student_name}</Link>{" "}
              <span className="ltr-inline font-mono text-xs">{c.addresses.join(" → ")}</span></p>
          ))}
        </Card>
      )}
    </>
  );
}
