"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { QuestionPreview } from "@/components/admin/QuestionPreview";
import { importPastedQuestions, type PasteImportResult } from "@/app/admin/actions";
import { buildPrompt, parseAiResponse, splitText, type ParsedQuestion } from "@/lib/extract/paste";

const asPreview = (q: ParsedQuestion) => ({
  type: q.type,
  stem: q.stem,
  body: q.type === "mcq" ? { options: q.options, answer: q.answerIndex } : { parts: q.parts },
  source: q.source,
  sourceBoard: q.board,
  sourceYear: q.year,
  explanation: q.explanation,
  figureNote: q.figureDescription,
});

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={done ? "btn btn-sm" : "btn btn-sm btn-primary"}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function AiImportForm({ topicId, context }: { topicId: string; context: string }) {
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [prompts, setPrompts] = useState<string[] | null>(null);
  const [reply, setReply] = useState("");
  const [unticked, setUnticked] = useState<Set<number>>(new Set());
  const [result, setResult] = useState<PasteImportResult | null>(null);
  const [pending, start] = useTransition();

  const parsed = useMemo(() => parseAiResponse(reply), [reply]);
  const importable = parsed.questions.map((q, i) => (!q.problem && !unticked.has(i) ? i : -1)).filter((i) => i >= 0);
  const mcq = importable.filter((i) => parsed.questions[i].type === "mcq").length;

  const generate = () => {
    const chunks = splitText(text);
    setPrompts(chunks.map((c, i) => buildPrompt({ text: c, context, part: i + 1, parts: chunks.length })));
  };

  const toggle = (i: number) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const submit = () =>
    start(async () => {
      const r = await importPastedQuestions({ topicId, sourceText: text, reply, defaultSource: source, pick: importable });
      setResult(r);
      if (r.ok) {
        setReply("");
        setUnticked(new Set());
      }
    });

  const reset = () => {
    setText("");
    setPrompts(null);
    setReply("");
    setUnticked(new Set());
    setResult(null);
  };

  return (
    <>
      <section className="card">
        <header className="card-h">
          <h2>1. Paste the question text</h2>
        </header>
        <div className="card-b form">
          <textarea
            className="textarea"
            style={{ minHeight: 220 }}
            placeholder={"Paste questions copied from a PDF, website or document — messy formatting is fine.\n\n১। ভরবেগের একক কোনটি? ক) kg m/s খ) kg m/s² গ) N m ঘ) J s উত্তর: ক\n\n২। 1200 kg ভরের একটি গাড়ি … ক) ভরবেগ কাকে বলে? ১ খ) …"}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPrompts(null);
            }}
          />
          <label className="label" htmlFor="src">
            Source <span className="opt-tag">optional · used when a question doesn&apos;t say where it is from</span>
          </label>
          <input
            id="src"
            className="input"
            placeholder="e.g. Dhaka Board 2023"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
          <div className="form-actions">
            <span className="muted small" style={{ marginRight: "auto", alignSelf: "center" }}>
              {text.trim() ? `${text.trim().length.toLocaleString()} characters` : ""}
            </span>
            <button className="btn btn-primary" onClick={generate} disabled={!text.trim()}>
              Generate AI prompt
            </button>
          </div>
        </div>
      </section>

      {prompts && (
        <section className="card">
          <header className="card-h">
            <h2>2. Copy the prompt into an AI</h2>
          </header>
          <div className="card-b form">
            <p className="hint" style={{ marginTop: 0 }}>
              Paste it into ChatGPT, Claude, Gemini or another chat AI, then copy the AI&apos;s whole reply.
              {prompts.length > 1 &&
                ` The text is long, so it was split into ${prompts.length} prompts. Send each one (a new chat for each works best) and paste all the replies together below.`}
            </p>
            {prompts.map((p, i) => (
              <div key={i} style={{ marginTop: 12 }}>
                <div className="add-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <strong className="small">{prompts.length > 1 ? `Prompt ${i + 1} of ${prompts.length}` : "Prompt"}</strong>
                  <CopyButton text={p} label={prompts.length > 1 ? `Copy prompt ${i + 1}` : "Copy prompt"} />
                </div>
                <textarea className="textarea short" readOnly value={p} onFocus={(e) => e.currentTarget.select()} />
              </div>
            ))}
          </div>
        </section>
      )}

      {(prompts || reply) && (
        <section className="card">
          <header className="card-h">
            <h2>3. Paste the AI&apos;s reply</h2>
          </header>
          <div className="card-b form">
            <textarea
              className="textarea"
              style={{ minHeight: 160, fontFamily: "var(--mono-font, monospace)", fontSize: 12.5 }}
              placeholder={'{\n  "questions": [ … ]\n}'}
              value={reply}
              onChange={(e) => {
                setReply(e.target.value);
                setUnticked(new Set());
                setResult(null);
              }}
            />
            {parsed.errors.map((e, i) => (
              <div key={i} className="notice err">
                {e}
              </div>
            ))}
          </div>
        </section>
      )}

      {result?.ok && (
        <div className="callout">
          Imported {result.mcqAdded} MCQ and {result.cqAdded} CQ.
          {result.duplicates > 0 && ` ${result.duplicates} already in the bank were skipped.`}
          {result.invalid > 0 && ` ${result.invalid} incomplete were ignored.`}{" "}
          <Link href={`/admin/topics/${topicId}`}>View topic</Link> ·{" "}
          <button className="link-btn" onClick={reset}>
            Import more
          </button>
        </div>
      )}
      {result && !result.ok && <div className="notice err">{result.error}</div>}

      {parsed.questions.length > 0 && (
        <section className="card">
          <header className="card-h">
            <h2>4. Check and import</h2>
            <div className="card-actions">
              <span className="muted small">
                {importable.length} of {parsed.questions.length} selected · {mcq} MCQ · {importable.length - mcq} CQ
              </span>
              <button className="btn btn-primary" onClick={submit} disabled={pending || !importable.length}>
                {pending ? "Importing…" : `Import ${importable.length} question${importable.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </header>
          <div className="card-b flush">
            <ol className="qlist">
              {parsed.questions.map((q, i) => (
                <li key={i} style={q.problem || unticked.has(i) ? { opacity: 0.55 } : undefined}>
                  <label style={{ display: "flex", gap: 12, alignItems: "flex-start", cursor: q.problem ? "default" : "pointer" }}>
                    <input
                      type="checkbox"
                      style={{ marginTop: 4 }}
                      checked={!q.problem && !unticked.has(i)}
                      disabled={!!q.problem}
                      onChange={() => toggle(i)}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span className="badge">{q.type === "mcq" ? "MCQ" : "CQ"}</span>
                      <QuestionPreview q={asPreview(q)} n={i + 1} />
                      {q.problem && <span className="badge danger">Can&apos;t import: {q.problem}</span>}
                      {q.warnings.map((w, j) => (
                        <div key={j} className="muted small">
                          ⚠ {w}
                        </div>
                      ))}
                    </div>
                  </label>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </>
  );
}
