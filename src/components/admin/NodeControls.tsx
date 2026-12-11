"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createNode, deleteNode, moveNode, nodeImpact, renameNode, type NodeKind } from "@/app/admin/actions";
import { Modal } from "../Modal";

const NOUN: Record<NodeKind, string> = { level: "class / semester", subject: "subject", topic: "topic" };

/** Name that turns into an input when "Rename" is pressed. */
export function RenameField({ kind, id, name, href }: { kind: NodeKind; id: string; name: string; href?: string }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <form
        className="inline-form"
        action={async (fd) => {
          await renameNode(fd);
          setEditing(false);
        }}
      >
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <input
          className="input"
          name="name"
          defaultValue={name}
          autoFocus
          required
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        />
        <button className="btn btn-primary btn-sm">Save</button>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </form>
    );
  }
  return (
    <span className="node-name">
      {href ? <Link href={href}>{name}</Link> : name}
      <button className="link-btn" onClick={() => setEditing(true)} title={`Rename ${NOUN[kind]}`}>
        Rename
      </button>
    </span>
  );
}

export function MoveButtons({ kind, id, first, last }: { kind: NodeKind; id: string; first: boolean; last: boolean }) {
  return (
    <form action={moveNode} className="move">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <button name="dir" value="up" disabled={first} title="Move up" aria-label="Move up">
        ↑
      </button>
      <button name="dir" value="down" disabled={last} title="Move down" aria-label="Move down">
        ↓
      </button>
    </form>
  );
}

export function DeleteNode({ kind, id, name, back }: { kind: NodeKind; id: string; name: string; back?: string }) {
  const [impact, setImpact] = useState<{ topics: number; questions: number } | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        className="link-btn danger"
        onClick={() => start(async () => setImpact(await nodeImpact(kind, id)))}
        disabled={pending && !impact}
      >
        Delete
      </button>
      {impact && (
        <Modal
          title={`Delete ${NOUN[kind]}?`}
          onClose={() => setImpact(null)}
          footer={
            <>
              <button className="btn" onClick={() => setImpact(null)}>
                Cancel
              </button>
              <button
                className="btn btn-danger"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await deleteNode(kind, id, back);
                    setImpact(null);
                  })
                }
              >
                {pending ? "Deleting…" : "Delete"}
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            <b>{name}</b>
          </p>
          <p className="src">
            {kind !== "topic" || impact.topics > 1
              ? `Removes ${impact.topics} topic(s) inside it. `
              : "Removes this topic. "}
            {impact.questions > 0
              ? `Its ${impact.questions} question(s) are kept and moved to Unsorted, where you can file them again.`
              : "No questions are affected."}
          </p>
        </Modal>
      )}
    </>
  );
}

/** One-line "add" form; extra hidden fields scope the new node. */
export function AddNode({
  kind,
  placeholder,
  hidden,
  parents,
}: {
  kind: NodeKind;
  placeholder: string;
  hidden?: Record<string, string>;
  /** topics only: offer a parent picker */
  parents?: { id: string; label: string }[];
}) {
  const [key, setKey] = useState(0);
  return (
    <form
      key={key}
      className="add-row"
      action={async (fd) => {
        await createNode(fd);
        setKey((k) => k + 1);
      }}
    >
      <input type="hidden" name="kind" value={kind} />
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input className="input" name="name" placeholder={placeholder} required autoComplete="off" />
      {parents && parents.length > 0 && (
        <select className="select" name="parentId" defaultValue="" title="Put it inside">
          <option value="">Top level (e.g. a chapter)</option>
          <optgroup label="Inside…">
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </optgroup>
        </select>
      )}
      <button className="btn btn-primary">Add</button>
    </form>
  );
}
