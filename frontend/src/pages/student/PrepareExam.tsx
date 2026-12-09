import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { Btn, Card, ErrorNote, Field, inputCls } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { api, errorMessage } from "../../services/api";
import type { StudentExam } from "../../types";
import { formatNumber } from "../../utils/format";

type Cam = "idle" | "testing" | "ok" | "failed";
type Mic = "idle" | "ok" | "failed";

export default function PrepareExam() {
  const { examId } = useParams();
  const nav = useNavigate();
  const exams = useQuery({ queryKey: ["s-exams"], queryFn: () => api.get<StudentExam[]>("/student/exams/") });
  const disclosure = useQuery({ queryKey: ["disclosure"], queryFn: () => api.get<{ version: string; retention_days: number }>("/monitoring/disclosure/") });
  const exam = exams.data?.find((e) => e.id === examId);
  const mode = exam?.monitoring_mode ?? "off";

  const [cam, setCam] = useState<Cam>("idle");
  const [mic, setMic] = useState<Mic>("idle");
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopPreview = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  useEffect(() => stopPreview, []);

  async function testCamera() {
    setCam("testing");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
      setCam("ok");
    } catch { setCam("failed"); }
  }

  async function testMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      s.getTracks().forEach((t) => t.stop());
      setMic("ok");
    } catch { setMic("failed"); }
  }

  const audio = !!exam?.audio_monitoring;
  const fsOk = !!document.fullscreenEnabled;
  const online = navigator.onLine;
  const ready = !!exam && online && (mode === "off" || (agree && !!disclosure.data && fsOk && (mode !== "camera" || cam === "ok") && (!audio || mic === "ok")));

  async function start() {
    if (!exam) return;
    setBusy(true);
    setError(null);
    // must run inside the click handler (user activation) before any await
    if (mode !== "off") void document.documentElement.requestFullscreen().catch(() => undefined);
    try {
      stopPreview();
      const a = await api.post<{ id: string }>(`/student/exams/${exam.id}/start/`, {
        access_code: code, consent_version: mode === "off" ? "" : disclosure.data?.version ?? "",
      });
      nav(`/student/attempts/${a.id}`);
    } catch (e) {
      setError(errorMessage(e));
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    } finally { setBusy(false); }
  }

  if (!exam) return <p className="text-slate-500">{fa.common.loading}</p>;
  const P = fa.prep;
  const Row = ({ ok, text }: { ok: boolean; text: string }) => <li className={ok ? "text-emerald-700" : "text-red-600"}>{ok ? "✓" : "✗"} {text}</li>;

  return (
    <>
      <h1 className="text-2xl font-bold">{P.title}: {exam.title}</h1>
      <Card className="space-y-3 text-sm">
        <p>{formatNumber(exam.duration_minutes)} دقیقه · {fa.stu.attempts}: {formatNumber(exam.attempts_used)}/{formatNumber(exam.max_attempts)}</p>
        {exam.description && <p className="whitespace-pre-wrap text-slate-600">{exam.description}</p>}
        <p className="text-slate-500">{fa.stu.serverTimer}</p>
      </Card>

      {mode === "off" ? <p className="text-sm text-slate-600">{P.noMonitoring}</p> : (
        <>
          <Card className="space-y-4">
            <h2 className="font-bold">{P.checks}</h2>
            <ul className="space-y-1 text-sm">
              <Row ok={online} text={online ? P.onlineOk : P.onlineFail} />
              <Row ok={fsOk} text={fsOk ? P.fullscreenOk : P.fullscreenFail} />
              {audio && <Row ok={mic === "ok"} text={mic === "ok" ? P.micOk : mic === "failed" ? P.micFail : P.testMic} />}
              {mode === "camera" && <Row ok={cam === "ok"} text={cam === "ok" ? P.cameraOk : cam === "failed" ? P.cameraFail : P.testCamera} />}
            </ul>
            {audio && <Btn variant="ghost" onClick={testMic}>{P.testMic}</Btn>}
            {mode === "camera" && (
              <div className="space-y-2">
                <Btn variant="ghost" onClick={testCamera} disabled={cam === "testing"}>{P.testCamera}</Btn>
                <video ref={videoRef} muted playsInline className={`h-36 rounded-lg bg-slate-900 ${cam === "ok" ? "" : "hidden"}`} />
                {cam === "ok" && <p className="text-xs text-slate-500">{P.previewNote}</p>}
              </div>
            )}
          </Card>
          <Card className="space-y-3 text-sm">
            <h2 className="font-bold">{P.disclosure}</h2>
            <p><b>{P.whatTitle}:</b> {P.whatBrowser} {mode === "camera" && P.whatCamera} {P.whatServer} {audio && P.whatAudio}</p>
            <p><b>{P.notTitle}:</b> {P.not}</p>
            <p><b>{P.whyTitle}:</b> {P.why}</p>
            <p><b>{P.whoTitle}:</b> {P.who}</p>
            <p><b>{P.keepTitle}:</b> {disclosure.data ? P.keep(disclosure.data.retention_days) : fa.common.loading}</p>
            <p><b>{P.limitTitle}:</b> {P.limit}</p>
            <label className="flex items-center gap-2 pt-2 font-medium"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{P.agree}</label>
          </Card>
        </>
      )}

      {exam.requires_code && <Field label={fa.stu.accessCode}><input className={`${inputCls} max-w-xs`} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} /></Field>}
      <ErrorNote message={error} />
      <Btn onClick={start} disabled={!ready || busy}>{P.start}</Btn>
    </>
  );
}
