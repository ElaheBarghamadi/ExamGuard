import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { Badge, Card } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api } from "../../services/api";
import type { AttemptRow } from "../../types";
import { formatDate, formatNumber } from "../../utils/format";

export default function ExamAttempts() {
  const { id } = useParams();
  const { data } = useQuery({ queryKey: ["attempts", id], queryFn: () => api.get<AttemptRow[]>(`/exams/${id}/attempts/`) });
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{fa.inst.attempts}</h1>
        <Link className="text-sm underline" to={`/instructor/exams/${id}`}>{fa.common.back}</Link>
      </div>
      <Card className="overflow-x-auto">
        {data?.length === 0 && <p className="text-sm text-slate-500">{fa.inst.noAttempts}</p>}
        {!!data?.length && (
          <table className="w-full text-start text-sm">
            <thead className="text-slate-500"><tr>
              <th className="py-2 text-start">{fa.inst.student}</th><th className="text-start">وضعیت</th>
              <th className="text-start">{fa.inst.score}</th><th className="text-start">شروع</th><th />
            </tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id} className="border-t border-slate-100">
                  <td className="py-2"><span className="ltr-inline">{a.student_email}</span></td>
                  <td><Badge tone={a.status === "in_progress" ? "amber" : "green"}>{fa.status[a.status]}</Badge></td>
                  <td>{a.score === null ? fa.common.none : `${formatNumber(Number(a.score))} / ${formatNumber(Number(a.max_score))}`}{a.needs_grading && <Badge tone="red">{fa.inst.needsGrading}</Badge>}</td>
                  <td>{formatDate(a.started_at)}</td>
                  <td className="space-x-3 space-x-reverse">{a.status !== "in_progress" && <Link className="text-brand-700 underline" to={`/instructor/attempts/${a.id}`}>{fa.inst.review}</Link>}<Link className="text-brand-700 underline" to={`/instructor/attempts/${a.id}/report`}>{fa.risk.report}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
