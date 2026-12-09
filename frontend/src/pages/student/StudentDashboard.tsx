import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { Badge, Btn, Card } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api } from "../../services/api";
import type { StudentAttemptRow, StudentExam } from "../../types";
import { formatDate, formatNumber } from "../../utils/format";

export default function StudentDashboard() {
  const nav = useNavigate();
  const exams = useQuery({ queryKey: ["s-exams"], queryFn: () => api.get<StudentExam[]>("/student/exams/") });
  const history = useQuery({ queryKey: ["s-attempts"], queryFn: () => api.get<StudentAttemptRow[]>("/student/attempts/") });

  return (
    <>
      <h1 className="text-2xl font-bold">{fa.stu.dashboard}</h1>
      <Card>
        <h2 className="mb-4 font-bold">{fa.stu.available}</h2>
        {exams.data?.length === 0 && <p className="text-sm text-slate-500">{fa.stu.noExams}</p>}
        <ul className="divide-y divide-slate-100">
          {exams.data?.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium">{e.title}</p>
                <p className="text-xs text-slate-500">
                  {formatNumber(e.duration_minutes)} دقیقه · {fa.stu.attempts}: {formatNumber(e.attempts_used)}/{formatNumber(e.max_attempts)} · {formatDate(e.starts_at)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {e.active_attempt ? <Btn onClick={() => nav(`/student/attempts/${e.active_attempt}`)}>{fa.stu.resume}</Btn>
                  : e.is_open ? <Btn onClick={() => nav(`/student/exams/${e.id}/prepare`)} disabled={e.attempts_used >= e.max_attempts}>{fa.stu.start}</Btn>
                  : <Badge>{fa.stu.closed}</Badge>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="mb-4 font-bold">{fa.stu.history}</h2>
        {history.data?.length === 0 && <p className="text-sm text-slate-500">{fa.stu.noHistory}</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {history.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>{a.exam.title} <span className="text-slate-500">#{formatNumber(a.attempt_number)}</span></span>
              <span className="flex items-center gap-2">
                <Badge tone={a.status === "in_progress" ? "amber" : "slate"}>{fa.status[a.status]}</Badge>
                {a.result.results_available
                  ? <Badge tone={a.result.passed ? "green" : "red"}>{formatNumber(Number(a.result.score))}/{formatNumber(Number(a.result.max_score))}</Badge>
                  : a.status !== "in_progress" && <span className="text-slate-500">{fa.stu.resultsPending}</span>}
                {a.status === "in_progress" && <Btn variant="ghost" onClick={() => nav(`/student/attempts/${a.id}`)}>{fa.stu.resume}</Btn>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
