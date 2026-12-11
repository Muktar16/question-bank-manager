"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteQuestion, moveQuestion } from "@/app/admin/actions";
import { Modal } from "../Modal";

/** `movable={false}` when rendered inside another form (forms can't nest). */
export function QuestionRowActions({
  id,
  first,
  last,
  movable = true,
}: {
  id: string;
  first: boolean;
  last: boolean;
  movable?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="qrow-actions">
      {movable && (
      <form action={moveQuestion} className="move">
        <input type="hidden" name="id" value={id} />
        <button name="dir" value="up" disabled={first} title="Move up" aria-label="Move up">
          ↑
        </button>
        <button name="dir" value="down" disabled={last} title="Move down" aria-label="Move down">
          ↓
        </button>
      </form>
      )}
      <Link className="btn btn-sm" href={`/admin/questions/${id}`}>
        Edit
      </Link>
      <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => setConfirm(true)}>
        Delete
      </button>
      {confirm && (
        <Modal
          title="Delete question?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await deleteQuestion(id);
                    setConfirm(false);
                  })
                }
              >
                {pending ? "Deleting…" : "Delete"}
              </button>
            </>
          }
        >
          <p style={{ margin: 0 }}>This removes the question from the bank permanently.</p>
        </Modal>
      )}
    </div>
  );
}
