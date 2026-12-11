import type { Question } from "@/db/schema";
import { LABELS_BN, LABELS_EN, isBangla } from "../reader/labels";

/** Compact, read-only rendering of a question for admin lists. */
export function QuestionPreview({
  q,
  n,
}: {
  q: Pick<Question, "type" | "stem" | "body" | "source" | "figureNote">;
  n: number;
}) {
  const body = q.body;
  return (
    <div className="qprev">
      <div className="qprev-stem">
        <span className="qprev-n">{n}</span>
        <span className="pre">{q.stem || <i className="muted">(no stimulus)</i>}</span>
      </div>
      {q.figureNote && <div className="qprev-fig">Figure: {q.figureNote}</div>}
      {"options" in body && (
        <ol className="qprev-opts">
          {body.options.map((o, j) => {
            const labels = isBangla(q.stem + body.options.join("")) ? LABELS_BN : LABELS_EN;
            return (
              <li key={j} className={j === body.answer ? "ans" : undefined}>
                <span className="opt-l">{labels[j]}</span> {o}
              </li>
            );
          })}
        </ol>
      )}
      {"options" in body && body.answer === null && <span className="badge warn">No answer key</span>}
      {"parts" in body && (
        <ul className="qprev-parts">
          {body.parts.map((p, j) => (
            <li key={j}>
              <span className="opt-l">{p.label}</span>
              <span className="pre grow">{p.text}</span>
              {p.marks != null && <span className="marks">{p.marks}</span>}
            </li>
          ))}
        </ul>
      )}
      {q.source && <div className="muted small">Source: {q.source}</div>}
    </div>
  );
}
