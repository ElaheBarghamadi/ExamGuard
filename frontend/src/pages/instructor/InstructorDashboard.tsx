import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { Badge, Card } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api } from "../../services/api";
import type { DashboardStats, Exam } from "../../types";
import { formatDate, formatNumber } from "../../utils/format";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold">{formatNumber(value)}</p>
    </Card>
  );
}

export default function InstructorDashboard() {
  const stats = useQuery({ queryKey: ["dash"], queryFn: () => api.get<DashboardStats>("/instructor/dashboard/") });
  const exams = useQuery({ queryKey: ["exams"], queryFn: () => api.get<Exam[]>("/exams/") });
  const s = stats.data;
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{fa.inst.dashboard}</h1>
        <Link to="/instructor/exams/new" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">{fa.inst.newExam}</Link>
      </div>
      {s && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label={fa.inst.totalExams} value={s.exams.total} />
          <Stat label={fa.inst.published} value={s.exams.published} />
          <Stat label={fa.inst.inProgress} value={s.attempts.in_progress} />
          <Stat label={fa.inst.needsGrading} value={s.attempts.needs_grading} />
        </div>
      )}
      <Card>
        <h2 className="mb-4 font-bold">{fa.inst.exams}</h2>
        {exams.data?.length === 0 && <p className="text-sm text-slate-500">{fa.inst.noExams}</p>}
        <ul className="divide-y divide-slate-100">
          {exams.data?.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <Link className="font-medium text-brand-700" to={`/instructor/exams/${e.id}`}>{e.title}</Link>
                <p className="text-xs text-slate-500">
                  {formatNumber(e.question_count)} {fa.inst.questions} · {formatNumber(e.duration_minutes)} دقیقه · {formatDate(e.starts_at)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge tone={e.status === "published" ? "green" : e.status === "draft" ? "amber" : "slate"}>{fa.status[e.status]}</Badge>
                <Link className="text-sm text-slate-600 underline" to={`/instructor/exams/${e.id}/attempts`}>{fa.inst.attempts}</Link>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
