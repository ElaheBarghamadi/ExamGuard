import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Btn, Card, ErrorNote } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { clearSessionMarker } from "../../monitoring/engine";
import { useMonitoring } from "../../monitoring/useMonitoring";
import { api, ApiError, errorMessage } from "../../services/api";
import type { AnswerValue, AttemptPayload, AttemptQuestion } from "../../types";
import { formatDuration, formatNumber } from "../../utils/format";

const EMPTY: AnswerValue = { selected_choice: null, text_value: "", bool_value: null };
type SaveState = "idle" | "saving" | "saved" | "error";

function body(q: AttemptQuestion, a: AnswerValue) {
  if (q.type === "mcq") return { question: q.id, selected_choice: a.selected_choice };
  if (q.type === "true_false") return { question: q.id, bool_value: a.bool_value };
  return { question: q.id, text_value: a.text_value };
}

export default function TakeExam() {
  const { id } = useParams();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["attempt", id], queryFn: () => api.get<AttemptPayload>(`/attempts/${id}/`), refetchOnWindowFocus: false,
  });
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [idx, setIdx] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answersRef = useRef<Record<string, AnswerValue>>({});
  const timers = useRef<Record<string, number>>({});
  const deadline = useRef(0);
  const submitting = useRef(false);

  const syncClock = useCallback((seconds: number) => {
    deadline.current = Date.now() + seconds * 1000;  // server-provided remaining time is authoritative
    setRemaining(seconds);
  }, []);

  useEffect(() => {
    if (!data) return;
    answersRef.current = data.answers;
    setAnswers(data.answers);
    syncClock(data.remaining_seconds);
  }, [data, syncClock]);

  const inProgress = data?.status === "in_progress";
  const questions = data?.questions ?? [];
  const mon = useMonitoring(data?.id, data?.monitoring_mode, inProgress, data?.audio_monitoring ?? false);
  useEffect(() => { if (data && data.status !== "in_progress") clearSessionMarker(data.id); }, [data]);

  const send = useCallback(async (q: AttemptQuestion) => {
    try {
      const r = await api.put<{ remaining_seconds: number }>(`/attempts/${id}/answers/`, body(q, answersRef.current[q.id] ?? EMPTY));
      syncClock(r.remaining_seconds);
      setSave("saved");
    } catch (e) {
      if (e instanceof ApiError && e.code === "attempt_closed") await qc.invalidateQueries({ queryKey: ["attempt", id] });
      else setSave("error");
    }
  }, [id, qc, syncClock]);

  function change(q: AttemptQuestion, patch: Partial<AnswerValue>) {
    answersRef.current = { ...answersRef.current, [q.id]: { ...EMPTY, ...answersRef.current[q.id], ...patch } };
    setAnswers(answersRef.current);
    setSave("saving");
    window.clearTimeout(timers.current[q.id]);
    timers.current[q.id] = window.setTimeout(() => { delete timers.current[q.id]; void send(q); }, 600);
  }

  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    try {
      const pending = questions.filter((q) => timers.current[q.id] !== undefined);
      pending.forEach((q) => { window.clearTimeout(timers.current[q.id]); delete timers.current[q.id]; });
      await Promise.all(pending.map((q) => send(q)));
      qc.setQueryData(["attempt", id], await api.post<AttemptPayload>(`/attempts/${id}/submit/`));
      await qc.invalidateQueries({ queryKey: ["s-attempts"] });
    } catch (e) { setError(errorMessage(e)); }
    finally { submitting.current = false; setConfirming(false); }
  }, [id, qc, questions, send]);

  useEffect(() => {
    if (!inProgress) return;
    const t = window.setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(t);
  }, [inProgress]);

  useEffect(() => { if (inProgress && remaining === 0) void submit(); }, [inProgress, remaining, submit]);

  if (!data) return <p className="p-8 text-slate-500">{fa.common.loading}</p>;

  if (!inProgress) {
    const r = data.result;
    return (
      <main className="mx-auto mt-24 max-w-md space-y-3 text-center">
        <Card>
          <h1 className="text-xl font-bold">{fa.stu.finished}</h1>
          <p className="mt-2 text-slate-600">{data.exam.title}</p>
          {r.results_available
            ? <p className="mt-4 text-lg">{fa.stu.yourScore}: {formatNumber(Number(r.score))} / {formatNumber(Number(r.max_score))} — {r.passed ? fa.stu.passed : fa.stu.failed}</p>
            : <p className="mt-4 text-slate-500">{fa.stu.resultsPending}</p>}
          <Link className="mt-6 inline-block text-brand-700 underline" to="/student">{fa.common.back}</Link>
        </Card>
      </main>
    );
  }

  const q = questions[idx];
  const a = answers[q.id] ?? EMPTY;
  const low = (remaining ?? 0) <= 60;
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <span className="font-bold">{data.exam.title}</span>
          <span aria-live="polite" className={`font-mono text-lg ${low ? "text-red-600" : ""}`} title={fa.stu.serverTimer}>
            {fa.stu.remaining}: <span className="ltr-inline">{formatDuration(remaining ?? 0)}</span>
          </span>
        </div>
      </header>
      {data.monitoring_mode !== "off" && (
        <div className="border-b border-slate-200 bg-slate-100 text-xs text-slate-600">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
            <span className="font-medium">● {fa.take.monitoringOn}: {data.monitoring_mode === "camera" ? fa.mon.camera : fa.mon.browser}</span>
            <span>{fa.mon.connL}: {mon.connection === "connected" ? fa.mon.online : fa.mon.reconnecting}</span>
            {data.monitoring_mode === "camera" && <span>{fa.mon.cameraL}: {fa.mon[mon.camera === "off" ? "unknown" : mon.camera as "ok"]}</span>}
            {data.audio_monitoring && <span>{fa.mon.micL}: {mon.microphone === "ok" ? fa.mon.ok : fa.mon.unavailable}</span>}
            {data.monitoring_mode === "camera" && mon.detector === "unavailable" && <span className="text-amber-700">{fa.take.detectorDown}</span>}
          </div>
          {!mon.fullscreen && document.fullscreenEnabled && (
            <div className="flex items-center justify-between bg-amber-50 px-4 py-2 text-amber-800">
              <span>{fa.take.fullscreenOut}</span>
              <Btn variant="ghost" onClick={() => void document.documentElement.requestFullscreen().catch(() => undefined)}>{fa.take.backToFs}</Btn>
            </div>
          )}
        </div>
      )}
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <nav aria-label={fa.stu.question} className="flex flex-wrap gap-2">
          {questions.map((x, i) => (
            <button key={x.id} onClick={() => setIdx(i)} aria-current={i === idx}
              className={`h-9 w-9 rounded-lg text-sm ${i === idx ? "bg-brand-600 text-white" : answers[x.id] && (answers[x.id].selected_choice || answers[x.id].text_value || answers[x.id].bool_value !== null) ? "bg-emerald-100" : "bg-white ring-1 ring-slate-300"}`}>
              {formatNumber(i + 1)}
            </button>
          ))}
        </nav>
        <Card className="space-y-4">
          <p className="text-sm text-slate-500">{fa.stu.question} {formatNumber(idx + 1)} · {fa.qtype[q.type]} · {q.points}</p>
          <p className="whitespace-pre-wrap text-lg">{q.text}</p>
          {q.type === "mcq" && (
            <div role="radiogroup" className="space-y-2">
              {q.choices?.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                  <input type="radio" name={q.id} checked={a.selected_choice === c.id} onChange={() => change(q, { selected_choice: c.id })} />{c.text}
                </label>
              ))}
            </div>
          )}
          {q.type === "true_false" && (
            <div className="flex gap-3">
              {[true, false].map((v) => (
                <Btn key={String(v)} variant={a.bool_value === v ? "primary" : "ghost"} onClick={() => change(q, { bool_value: v })}>{v ? fa.inst.true_ : fa.inst.false_}</Btn>
              ))}
            </div>
          )}
          {q.type === "short" && <input className="w-full rounded-lg border border-slate-300 px-3 py-2" value={a.text_value} onChange={(e) => change(q, { text_value: e.target.value })} />}
          {q.type === "descriptive" && <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2" rows={8} value={a.text_value} onChange={(e) => change(q, { text_value: e.target.value })} />}
        </Card>
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <Btn variant="ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>{fa.stu.prev}</Btn>
            <Btn variant="ghost" disabled={idx === questions.length - 1} onClick={() => setIdx(idx + 1)}>{fa.stu.next}</Btn>
          </div>
          <span className="text-sm text-slate-500" aria-live="polite">
            {save === "saving" ? fa.stu.saving : save === "saved" ? fa.stu.saved : save === "error" ? fa.stu.saveError : ""}
          </span>
        </div>
        <ErrorNote message={error} />
        {confirming ? (
          <Card className="space-y-3">
            <p>{fa.stu.confirmSubmit}</p>
            <div className="flex gap-2"><Btn onClick={() => void submit()}>{fa.stu.submit}</Btn><Btn variant="ghost" onClick={() => setConfirming(false)}>{fa.common.cancel}</Btn></div>
          </Card>
        ) : <Btn onClick={() => setConfirming(true)}>{fa.stu.submit}</Btn>}
      </main>
    </div>
  );
}
