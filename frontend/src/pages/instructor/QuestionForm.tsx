import { useState } from "react";

import { Btn, ErrorNote, Field, inputCls } from "../../components/ui";
import { fa } from "../../i18n/fa";
import { errorMessage } from "../../services/api";
import type { QuestionType } from "../../types";

interface Props { onSubmit: (payload: Record<string, unknown>) => Promise<void> }

export default function QuestionForm({ onSubmit }: Props) {
  const [type, setType] = useState<QuestionType>("mcq");
  const [text, setText] = useState("");
  const [points, setPoints] = useState("1");
  const [choices, setChoices] = useState(["", "", "", ""]);
  const [correct, setCorrect] = useState(0);
  const [tf, setTf] = useState(true);
  const [accepted, setAccepted] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const base: Record<string, unknown> = { type, text, points };
    if (type === "mcq") {
      const filled = choices.map((t, i) => ({ text: t.trim(), is_correct: i === correct })).filter((c) => c.text);
      if (!filled.some((c) => c.is_correct)) return setError("گزینه‌ی صحیح باید پر شده باشد.");
      base.choices = filled;
    } else if (type === "true_false") base.tf_answer = tf;
    else if (type === "short") base.accepted_answers = accepted.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
    try {
      await onSubmit(base);
      setText(""); setChoices(["", "", "", ""]); setCorrect(0); setAccepted("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-4">
      <h3 className="font-medium">{fa.inst.addQuestion}</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="نوع">
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
            {Object.entries(fa.qtype).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label={fa.inst.points}>
          <input className={inputCls} dir="ltr" type="number" min="0.01" step="0.01" value={points} onChange={(e) => setPoints(e.target.value)} />
        </Field>
      </div>
      <Field label={fa.inst.text}><textarea className={inputCls} rows={2} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      {type === "mcq" && (
        <div className="space-y-2">
          <p className="text-sm text-slate-700">{fa.inst.choices}</p>
          {choices.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="correct" checked={correct === i} onChange={() => setCorrect(i)} aria-label={fa.inst.correct} />
              <input className={inputCls} value={c} onChange={(e) => setChoices(choices.map((x, j) => (j === i ? e.target.value : x)))} />
            </div>
          ))}
        </div>
      )}
      {type === "true_false" && (
        <Field label={fa.inst.tf}>
          <select className={inputCls} value={String(tf)} onChange={(e) => setTf(e.target.value === "true")}>
            <option value="true">{fa.inst.true_}</option><option value="false">{fa.inst.false_}</option>
          </select>
        </Field>
      )}
      {type === "short" && <Field label={fa.inst.accepted}><input className={inputCls} value={accepted} onChange={(e) => setAccepted(e.target.value)} /></Field>}
      <ErrorNote message={error} />
      <Btn type="button" onClick={submit} disabled={!text.trim()}>{fa.inst.addQuestion}</Btn>
    </div>
  );
}
