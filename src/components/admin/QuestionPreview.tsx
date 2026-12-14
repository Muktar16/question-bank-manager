import type { Question } from "@/db/schema";
import { LABELS_BN, LABELS_EN, isBangla } from "../reader/labels";
import { MathText } from "../reader/MathText";

/** Compact, read-only rendering of a question for admin lists. */
export function QuestionPreview({
  q,
  n,
}: {
  q: Pick<Question, "type" | "stem" | "body" | "source" | "sourceBoard" | "sourceYear" | "explanation" | "figureNote">;
  n: number;
}) {
  const body = q.body;
  const sourceHead = [q.sourceBoard, q.sourceYear?.toString()].filter(Boolean).join(" ");
  return (
    <div className="qprev">
      <div className="qprev-stem">
        <span className="qprev-n">{n}</span>
        <span className="pre">
          <MathText text={q.stem || " "} />
        </span>
        {!q.stem && <i className="muted"> (no stimulus)</i>}
      </div>
      {q.figureNote && <div className="qprev-fig">Figure: {q.figureNote}</div>}
      {"options" in body && (
        <ol className="qprev-opts">
          {body.options.map((o, j) => {
            const labels = isBangla(q.stem + body.options.join("")) ? LABELS_BN : LABELS_EN;
            return (
              <li key={j} className={j === body.answer ? "ans" : undefined}>
                <span className="opt-l">{labels[j]}</span> <MathText text={o} />
              </li>
            );
          })}
        </ol>
      )}
      {"options" in body && body.answer === null && <span className="badge warn">No answer key</span>}
      {q.explanation && <span className="badge">ব্যাখ্যা ✓</span>}
      {"parts" in body && (
        <ul className="qprev-parts">
          {body.parts.map((p, j) => (
            <li key={j}>
              <span className="opt-l">{p.label}</span>
              <span className="pre grow">
                <MathText text={p.text} />
              </span>
              {p.marks != null && <span className="marks">{p.marks}</span>}
            </li>
          ))}
        </ul>
      )}
      {"parts" in body && body.parts.some((p) => p.solution) && <span className="badge">সমাধান ✓</span>}
      {(sourceHead || q.source) && (
        <div className="muted small">
          Source: {sourceHead}
          {sourceHead && q.source ? " · " : ""}
          {q.source}
        </div>
      )}
    </div>
  );
}
