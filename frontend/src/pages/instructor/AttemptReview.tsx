import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router-dom";

import { Badge, Btn, Card, ErrorNote, inputCls } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api, errorMessage } from "../../services/api";
import type { Review } from "../../types";
import { formatNumber } from "../../utils/format";

export default function AttemptReview() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["review", id], queryFn: () => api.get<Review>(`/attempts/${id}/review/`) });
  const [points, setPoints] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function grade() {
    setError(null);
    const grades = Object.entries(points).filter(([, v]) => v !== "").map(([question, p]) => ({ question, points: p, feedback: feedback[question] ?? "" }));
    try {
      await api.post(`/attempts/${id}/grade/`, { grades });
      await qc.invalidateQueries({ queryKey: ["review", id] });
    } catch (e) { setError(errorMessage(e)); }
  }

  if (!data) return null;
  return (
    <>
      <h1 className="text-2xl font-bold">{fa.inst.review}: <span className="ltr-inline">{data.student}</span></h1>
      <p className="text-slate-600">{fa.inst.score}: {data.score === null ? fa.common.none : `${formatNumber(Number(data.score))} / ${formatNumber(Number(data.max_score))}`} {data.needs_grading && <Badge tone="red">{fa.inst.needsGrading}</Badge>}</p>
      {data.questions.map((q, i) => (
        <Card key={q.id} className="space-y-2 text-sm">
          <p><b>{formatNumber(i + 1)}.</b> {q.text} <Badge>{fa.qtype[q.type]}</Badge> ({q.points})</p>
          {q.type === "mcq" && <ul className="list-disc ps-5">{q.choices.map((c) => (
            <li key={c.id} className={c.is_correct ? "text-emerald-700" : ""}>{c.text}{q.answer?.selected_choice === c.id && " ◀"}</li>))}</ul>}
          {q.type === "true_false" && <p>{fa.stu.yourAnswer}: {q.answer?.bool_value === null || !q.answer ? fa.common.none : q.answer.bool_value ? fa.inst.true_ : fa.inst.false_}</p>}
          {(q.type === "short" || q.type === "descriptive") && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{q.answer?.text_value || fa.common.none}</p>}
          {q.manual ? (
            <div className="flex flex-wrap items-end gap-3">
              <input className={`${inputCls} w-28`} dir="ltr" type="number" min={0} max={Number(q.points)} step="0.25" placeholder={fa.inst.score}
                value={points[q.id] ?? q.answer?.points_awarded ?? ""} onChange={(e) => setPoints({ ...points, [q.id]: e.target.value })} />
              <input className={`${inputCls} flex-1`} placeholder={fa.inst.feedback} value={feedback[q.id] ?? q.answer?.feedback ?? ""} onChange={(e) => setFeedback({ ...feedback, [q.id]: e.target.value })} />
            </div>
          ) : <p className="text-slate-500">{fa.inst.noteAuto}: {q.answer?.points_awarded ?? 0}</p>}
        </Card>
      ))}
      <ErrorNote message={error} />
      {data.questions.some((q) => q.manual) && <Btn onClick={grade}>{fa.inst.grade}</Btn>}
    </>
  );
}
