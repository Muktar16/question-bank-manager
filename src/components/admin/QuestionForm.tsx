"use client";

import { startTransition, useActionState, useState } from "react";
import { saveQuestion, type QuestionFormState } from "@/app/admin/actions";
import type { CqPart, QuestionType } from "@/db/schema";
import { LABELS_BN, LABELS_EN, isBangla } from "../reader/labels";
import { TopicSelect, type TopicOption } from "./TopicSelect";

export type QuestionDraft = {
  id?: string;
  topicId: string | null;
  type: QuestionType;
  stem: string;
  options?: string[];
  answer?: number | null;
  parts?: CqPart[];
  source: string | null;
  figureNote: string | null;
};

const DEFAULT_PARTS: CqPart[] = [
  { label: "ক", text: "", marks: 1 },
  { label: "খ", text: "", marks: 2 },
  { label: "গ", text: "", marks: 3 },
  { label: "ঘ", text: "", marks: 4 },
];

function McqFields({ draft }: { draft: QuestionDraft }) {
  const [stem, setStem] = useState(draft.stem);
  const [options, setOptions] = useState(draft.options?.length ? draft.options : ["", "", "", ""]);
  const [answer, setAnswer] = useState<number | null>(draft.answer ?? null);
  const labels = isBangla(stem + options.join("")) ? LABELS_BN : LABELS_EN;

  return (
    <>
      <label className="label" htmlFor="stem">
        Question
      </label>
      <textarea
        id="stem"
        name="stem"
        className="textarea short"
        value={stem}
        onChange={(e) => setStem(e.target.value)}
        required
        autoFocus={!draft.id}
      />
      <label className="label">Options — tick the correct one</label>
      <div className="opt-edit">
        {options.map((o, i) => (
          <div key={i} className="opt-row">
            <label className={`omr-pick${answer === i ? " on" : ""}`} title="Correct answer">
              <input type="radio" name="answer" value={i} checked={answer === i} onChange={() => setAnswer(i)} />
              <span>{labels[i]}</span>
            </label>
            <input
              className="input"
              name="option"
              value={o}
              placeholder={`Option ${labels[i]}`}
              onChange={(e) => setOptions((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {options.length > 2 && (
              <button
                type="button"
                className="link-btn"
                title="Remove option"
                onClick={() => {
                  setOptions((p) => p.filter((_, j) => j !== i));
                  setAnswer((a) => (a === null || a === i ? null : a > i ? a - 1 : a));
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      {/* empty value means "no key" when nothing is ticked */}
      {answer === null && <input type="hidden" name="answer" value="" />}
      <div className="row-tools">
        {options.length < 6 && (
          <button type="button" className="btn btn-sm" onClick={() => setOptions((p) => [...p, ""])}>
            + Option
          </button>
        )}
        {answer !== null && (
          <button type="button" className="btn btn-sm" onClick={() => setAnswer(null)}>
            Clear answer
          </button>
        )}
      </div>
    </>
  );
}

function CqFields({ draft }: { draft: QuestionDraft }) {
  const [parts, setParts] = useState<CqPart[]>(draft.parts?.length ? draft.parts : DEFAULT_PARTS);
  const set = (i: number, patch: Partial<CqPart>) => setParts((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const total = parts.reduce((s, p) => s + (p.marks ?? 0), 0);

  return (
    <>
      <label className="label" htmlFor="stem">
        Stimulus (উদ্দীপক)
      </label>
      <textarea id="stem" name="stem" className="textarea" defaultValue={draft.stem} autoFocus={!draft.id} />
      <label className="label">Questions · total {total} marks</label>
      <div className="part-edit">
        {parts.map((p, i) => (
          <div key={i} className="part-row">
            <input
              className="input lbl-in"
              name="partLabel"
              value={p.label}
              onChange={(e) => set(i, { label: e.target.value })}
              aria-label="Label"
            />
            <textarea
              className="input grow"
              name="partText"
              rows={1}
              value={p.text}
              onChange={(e) => set(i, { text: e.target.value })}
              placeholder={`Question (${p.label})`}
            />
            <input
              className="input marks-in"
              name="partMarks"
              type="number"
              min={0}
              max={20}
              value={p.marks ?? ""}
              onChange={(e) => set(i, { marks: e.target.value === "" ? null : Number(e.target.value) })}
              aria-label="Marks"
            />
            {parts.length > 1 && (
              <button
                type="button"
                className="link-btn"
                title="Remove part"
                onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="row-tools">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setParts((ps) => [...ps, { label: LABELS_BN[ps.length] ?? "", text: "", marks: null }])}
        >
          + Part
        </button>
      </div>
    </>
  );
}

export function QuestionForm({
  draft,
  topics,
  back,
}: {
  draft: QuestionDraft;
  topics: TopicOption[];
  back?: string;
}) {
  const [state, action, pending] = useActionState<QuestionFormState, FormData>(saveQuestion, {});
  // After an add, `saved` changes: re-keying clears the question fields
  // (topic and source stay) ready for the next one.
  const round = state.saved ?? 0;

  return (
    <form
      className="form q-form"
      onSubmit={(e) => {
        // Not `action={action}`: React would reset every field, even when saving fails.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="type" value={draft.type} />
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      {back && <input type="hidden" name="back" value={back} />}

      <div key={round}>{draft.type === "mcq" ? <McqFields draft={draft} /> : <CqFields draft={draft} />}</div>

      <div className="grid2">
        <div>
          <label className="label" htmlFor="source">
            Source <span className="opt-tag">optional</span>
          </label>
          <input
            id="source"
            name="source"
            className="input"
            defaultValue={draft.source ?? ""}
            placeholder="e.g. Dhaka Board 2023"
          />
        </div>
        <div>
          <label className="label" htmlFor="topicId">
            Topic
          </label>
          <TopicSelect id="topicId" name="topicId" options={topics} defaultValue={draft.topicId ?? ""} allowNone />
        </div>
      </div>
      <div key={`f${round}`}>
        <label className="label" htmlFor="figureNote">
          Figure note <span className="opt-tag">optional</span>
        </label>
        <input
          id="figureNote"
          name="figureNote"
          className="input"
          defaultValue={draft.figureNote ?? ""}
          placeholder="If the question relies on a diagram, describe it here"
        />
      </div>

      {state.error ? (
        <div className="notice err">{state.error}</div>
      ) : (
        state.saved && <div className="notice info">Question added. The form is ready for the next one.</div>
      )}
      <div className="form-actions">
        {back && (
          <a className="btn" href={back}>
            Cancel
          </a>
        )}
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : draft.id ? "Save changes" : `Add ${draft.type.toUpperCase()}`}
        </button>
      </div>
    </form>
  );
}
