"use client";

import type { HighlightColor } from "@/db/schema";
import { HIGHLIGHT_COLORS } from "@/db/schema";
import { Modal } from "../Modal";
import type { useAnnotations } from "./useAnnotations";

type Anno = ReturnType<typeof useAnnotations>;

const clampX = (x: number) => Math.min(Math.max(x, 150), window.innerWidth - 150);

/**
 * Floating chrome for annotations: the toolbar over a fresh selection, the
 * edit popover on an existing mark, and the note editor. Rendered at the
 * reader's root so nothing here zooms with the page.
 */
export function AnnotationUI({ anno }: { anno: Anno }) {
  const { spot, popover, noteDraft, signedIn } = anno;

  return (
    <>
      {spot && (
        <div
          className="anno-ui anno-toolbar"
          style={{ left: clampX(spot.x), top: Math.max(10, spot.y - 46) }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {signedIn ? (
            <>
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  className={`swatch sw-${c}`}
                  title={`Highlight ${c}`}
                  aria-label={`Highlight ${c}`}
                  onClick={() => anno.apply("highlight", c as HighlightColor)}
                />
              ))}
              <span className="anno-sep" />
              <button className="anno-btn" title="Underline" onClick={() => anno.apply("underline")}>
                <u>U</u>
              </button>
              <button className="anno-btn" title="Strikethrough" onClick={() => anno.apply("strike")}>
                <s>S</s>
              </button>
              <button className="anno-btn" title="Add a note" onClick={() => anno.openNoteFor(spot)}>
                ✎
              </button>
            </>
          ) : (
            <span className="anno-guest">Sign in to highlight — your marks follow you across devices.</span>
          )}
        </div>
      )}

      {popover && (
        <div
          className="anno-ui anno-pop"
          style={{ left: clampX(popover.x), top: Math.max(10, popover.y - 46) }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {popover.ann.kind === "highlight" && (
            <>
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  className={`swatch sw-${c}${popover.ann.color === c ? " on" : ""}`}
                  title={`Change to ${c}`}
                  aria-label={`Change to ${c}`}
                  onClick={() => {
                    anno.update(popover.ann.id, { color: c as HighlightColor });
                    anno.setPopover(null);
                  }}
                />
              ))}
              <span className="anno-sep" />
            </>
          )}
          {popover.ann.kind === "note" && (
            <>
              <button
                className="anno-btn"
                title="Edit note"
                onClick={() => {
                  anno.openNoteFor(popover.ann);
                  anno.setPopover(null);
                }}
              >
                ✎
              </button>
              <span className="anno-sep" />
            </>
          )}
          <button
            className="anno-btn"
            title="Remove"
            onClick={() => {
              anno.remove(popover.ann.id);
            }}
          >
            ×
          </button>
        </div>
      )}

      {noteDraft && (
        <Modal
          title="Note"
          onClose={() => anno.setNoteDraft(null)}
          footer={
            <>
              <button type="button" className="pbtn" onClick={() => anno.setNoteDraft(null)}>
                Cancel
              </button>
              <button type="button" className="pbtn solid" onClick={() => void anno.saveNote()}>
                Save note
              </button>
            </>
          }
        >
          <p className="src" style={{ marginTop: 0 }}>
            {noteDraft.ann ? "Editing your note." : noteDraft.spot ? `On: “${noteDraft.spot.quote}”` : ""}
          </p>
          <textarea
            className="note-text"
            autoFocus
            rows={5}
            value={noteDraft.body}
            onChange={(e) => anno.setNoteDraft({ ...noteDraft, body: e.target.value })}
            placeholder="Your note…"
          />
        </Modal>
      )}
    </>
  );
}
