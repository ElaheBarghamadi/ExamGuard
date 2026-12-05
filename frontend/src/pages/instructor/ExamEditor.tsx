import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { Badge, Btn, Card, ErrorNote, Field, inputCls } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api, errorMessage } from "../../services/api";
import type { Exam, Question } from "../../types";
import { formatNumber, fromLocalInput, toLocalInput } from "../../utils/format";
import QuestionForm from "./QuestionForm";

const blank = {
  title: "", description: "", duration_minutes: "30", max_attempts: "1", passing_score: "50",
  starts_at: "", ends_at: "", shuffle_questions: false, shuffle_options: false, access_code: "", monitoring_mode: "off", audio_monitoring: false,
};

export default function ExamEditor() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);

  const exam = useQuery({ queryKey: ["exam", id], queryFn: () => api.get<Exam>(`/exams/${id}/`), enabled: !isNew });
  const questions = useQuery({ queryKey: ["questions", id], queryFn: () => api.get<Question[]>(`/exams/${id}/questions/`), enabled: !isNew });

  useEffect(() => {
    const e = exam.data;
    if (!e) return;
    setForm({
      title: e.title, description: e.description, duration_minutes: String(e.duration_minutes),
      max_attempts: String(e.max_attempts), passing_score: String(e.passing_score),
      starts_at: toLocalInput(e.starts_at), ends_at: toLocalInput(e.ends_at),
      shuffle_questions: e.shuffle_questions, shuffle_options: e.shuffle_options, access_code: e.access_code,
      monitoring_mode: e.monitoring_mode, audio_monitoring: e.audio_monitoring,
    });
  }, [exam.data]);

  const locked = !!exam.data && exam.data.status !== "draft";
  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try { await fn(); } catch (e) { setError(errorMessage(e)); }
  }
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ["exam", id] }), qc.invalidateQueries({ queryKey: ["questions", id] }),
    qc.invalidateQueries({ queryKey: ["exams"] }), qc.invalidateQueries({ queryKey: ["dash"] }),
  ]);

  const save = () => run(async () => {
    const payload = {
      title: form.title, description: form.description, duration_minutes: Number(form.duration_minutes),
      max_attempts: Number(form.max_attempts), passing_score: form.passing_score,
      starts_at: fromLocalInput(form.starts_at), ends_at: fromLocalInput(form.ends_at),
      shuffle_questions: form.shuffle_questions, shuffle_options: form.shuffle_options, access_code: form.access_code,
      monitoring_mode: form.monitoring_mode, audio_monitoring: form.monitoring_mode !== "off" && form.audio_monitoring,
    };
    if (isNew) {
      const created = await api.post<Exam>("/exams/", payload);
      await refresh();
      nav(`/instructor/exams/${created.id}`);
    } else {
      const body = locked ? { title: payload.title, description: payload.description, ends_at: payload.ends_at } : payload;
      await api.patch(`/exams/${id}/`, body);
      await refresh();
    }
  });

  const act = (path: string) => run(async () => { await api.post(`/exams/${id}/${path}/`); await refresh(); });
  const addQuestion = async (payload: Record<string, unknown>) => { await api.post(`/exams/${id}/questions/`, payload); await refresh(); };
  const removeQuestion = (qid: string) => run(async () => { await api.del(`/questions/${qid}/`); await refresh(); });

  const e = exam.data;
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{isNew ? fa.inst.newExam : form.title}</h1>
        {e && <Badge tone={e.status === "published" ? "green" : "amber"}>{fa.status[e.status]}</Badge>}
      </div>
      <Card className="space-y-4">
        {locked && <p className="text-sm text-amber-700">{fa.inst.lockedNote}</p>}
        <Field label={fa.inst.title}><input className={inputCls} value={form.title} onChange={(x) => set("title", x.target.value)} /></Field>
        <Field label={fa.inst.description}><textarea className={inputCls} rows={2} value={form.description} onChange={(x) => set("description", x.target.value)} /></Field>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label={fa.inst.duration}><input className={inputCls} dir="ltr" type="number" min={1} disabled={locked} value={form.duration_minutes} onChange={(x) => set("duration_minutes", x.target.value)} /></Field>
          <Field label={fa.inst.maxAttempts}><input className={inputCls} dir="ltr" type="number" min={1} disabled={locked} value={form.max_attempts} onChange={(x) => set("max_attempts", x.target.value)} /></Field>
          <Field label={fa.inst.passing}><input className={inputCls} dir="ltr" type="number" min={0} max={100} disabled={locked} value={form.passing_score} onChange={(x) => set("passing_score", x.target.value)} /></Field>
          <Field label={fa.inst.startsAt}><input className={inputCls} dir="ltr" type="datetime-local" disabled={locked} value={form.starts_at} onChange={(x) => set("starts_at", x.target.value)} /></Field>
          <Field label={fa.inst.endsAt}><input className={inputCls} dir="ltr" type="datetime-local" value={form.ends_at} onChange={(x) => set("ends_at", x.target.value)} /></Field>
          <Field label={fa.mon.modeLabel}>
            <select className={inputCls} disabled={locked} value={form.monitoring_mode} onChange={(x) => set("monitoring_mode", x.target.value)}>
              <option value="off">{fa.mon.off}</option><option value="browser">{fa.mon.browser}</option><option value="camera">{fa.mon.camera}</option>
            </select>
          </Field>
          <Field label={fa.inst.accessCode}><input className={inputCls} dir="ltr" disabled={locked} value={form.access_code} onChange={(x) => set("access_code", x.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" disabled={locked || form.monitoring_mode === "off"} checked={form.audio_monitoring} onChange={(x) => set("audio_monitoring", x.target.checked)} />{fa.inst.audio}</label>
          <label className="flex items-center gap-2"><input type="checkbox" disabled={locked} checked={form.shuffle_questions} onChange={(x) => set("shuffle_questions", x.target.checked)} />{fa.inst.shuffleQ}</label>
          <label className="flex items-center gap-2"><input type="checkbox" disabled={locked} checked={form.shuffle_options} onChange={(x) => set("shuffle_options", x.target.checked)} />{fa.inst.shuffleO}</label>
        </div>
        <ErrorNote message={error} />
        <div className="flex flex-wrap gap-2">
          <Btn onClick={save} disabled={!form.title.trim()}>{fa.common.save}</Btn>
          {e?.status === "draft" && <Btn variant="ghost" onClick={() => act("publish")}>{fa.inst.publish}</Btn>}
          {e && e.status !== "archived" && <Btn variant="ghost" onClick={() => act("archive")}>{fa.inst.archive}</Btn>}
          {e && e.status !== "draft" && !e.results_published && <Btn variant="ghost" onClick={() => act("publish-results")}>{fa.inst.publishResults}</Btn>}
          {e?.results_published && <Badge tone="green">{fa.inst.resultsPublished}</Badge>}
          {e && <Link className="self-center text-sm underline" to={`/instructor/exams/${e.id}/attempts`}>{fa.inst.attempts}</Link>}
          {e && e.monitoring_mode !== "off" && <Link className="self-center text-sm text-brand-700 underline" to={`/instructor/exams/${e.id}/monitor`}>{fa.mon.title}</Link>}
          {e && e.monitoring_mode !== "off" && <Link className="self-center text-sm underline" to={`/instructor/exams/${e.id}/network`}>{fa.net.title}</Link>}
        </div>
      </Card>

      {!isNew && (
        <Card className="space-y-4">
          <h2 className="font-bold">{fa.inst.questions} ({formatNumber(questions.data?.length ?? 0)})</h2>
          <ol className="space-y-3">
            {questions.data?.map((q, i) => (
              <li key={q.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p><b>{formatNumber(i + 1)}.</b> {q.text} <Badge>{fa.qtype[q.type]}</Badge> <span className="text-slate-500">({q.points})</span></p>
                  <Btn variant="danger" onClick={() => removeQuestion(q.id)}>{fa.common.delete}</Btn>
                </div>
                {q.type === "mcq" && <ul className="mt-2 list-disc ps-5">{q.choices.map((c) => <li key={c.id} className={c.is_correct ? "font-medium text-emerald-700" : ""}>{c.text}</li>)}</ul>}
                {q.type === "true_false" && <p className="mt-1 text-emerald-700">{q.tf_answer ? fa.inst.true_ : fa.inst.false_}</p>}
                {q.type === "short" && <p className="mt-1 text-emerald-700">{q.accepted_answers.join("، ")}</p>}
              </li>
            ))}
          </ol>
          <QuestionForm onSubmit={addQuestion} />
          <p className="text-xs text-slate-500">{fa.inst.questionsLocked}</p>
        </Card>
      )}
    </>
  );
}
