"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TopicSelect, type TopicOption } from "@/components/admin/TopicSelect";

type UploadRow = {
  id: string;
  fileName: string;
  kind: string;
  status: "processing" | "done" | "failed";
  method: string | null;
  error: string | null;
  topicId: string | null;
  mcqAdded: number;
  cqAdded: number;
  duplicates: number;
  skipped: number;
  createdAt: string;
};

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,.txt,.md";
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

export function UploadForm({ topics }: { topics: TopicOption[] }) {
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [topicId, setTopicId] = useState("");
  const [source, setSource] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<UploadRow[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load the history, and keep polling while anything is still being read.
  const pending = rows.some((r) => r.status === "processing");
  useEffect(() => {
    let alive = true;
    const tick = () =>
      fetch("/api/uploads", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => alive && json && setRows(json.uploads))
        .catch(() => {});
    tick();
    const t = pending ? setInterval(tick, 2000) : undefined;
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pending]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setFiles((prev) => [...prev, ...Array.from(list)].slice(0, 10));
  };

  const submit = async () => {
    setError(null);
    if (!files.length && !text.trim()) {
      setError("Choose at least one file or paste some questions.");
      return;
    }
    setBusy(true);
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    fd.append("text", text);
    fd.append("topicId", topicId);
    fd.append("source", source);
    try {
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      setFiles([]);
      setText("");
      // New rows arrive as "processing", which starts the polling effect.
      setRows((prev) => [...(json.uploads as UploadRow[]), ...prev.filter((r) => !json.uploads.some((u: UploadRow) => u.id === r.id))]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <section className="card">
    <header className="card-h"><h2>New import</h2><span className="muted small">Max 10 files · 20 MB each</span></header>
    <div className="card-b form">
      <label className="label">1. Files</label>
      <div
        className={`dropzone${over ? " over" : ""}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          addFiles(e.dataTransfer.files);
        }}
      >
        <div className="big">Drop question papers here, or click to choose</div>
        <div className="small">Photos or scans (JPG, PNG, WebP), PDF papers, or .txt files. MCQ, CQ or both.</div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {files.length > 0 && (
        <div className="chips">
          {files.map((f, i) => (
            <span className="chip" key={i}>
              {f.name} · {kb(f.size)}
              <button title="Remove" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <label className="label" htmlFor="paste">
        2. Or paste questions as text
      </label>
      <textarea
        id="paste"
        className="textarea"
        placeholder={"1. The dimension of impulse is —\n(a) MLT⁻¹ (b) MLT⁻² (c) ML²T⁻¹ (d) ML⁻¹T\nAns: a\n\n2. A car of mass 1200 kg …\n(a) What is impulse? 1\n(b) …"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      <label className="label">3. Where should these questions go?</label>
      <div className="grid2">
        <TopicSelect
          options={topics}
          allowNone
          noneLabel="Unsorted — I'll file them later"
          value={topicId}
          onChange={(e) => setTopicId(e.target.value)}
          aria-label="Topic"
        />
        <input
          className="input"
          placeholder="Source, e.g. Dhaka Board 2023 (optional)"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
      </div>
      <p className="muted small">Source is used only when the document doesn&apos;t say where a question is from.</p>

      {error && <div className="notice err">{error}</div>}
      <div className="form-actions">
        <button className="btn btn-primary" onClick={submit} disabled={busy}>
          {busy ? "Uploading…" : "Upload & classify"}
        </button>
      </div>

    </div>
    </section>

    <section className="card">
      <header className="card-h"><h2>History</h2></header>
      <div className="card-b flush">
      {rows.length === 0 ? (
        <p className="empty-row">No uploads yet.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>File</th>
              <th>Status</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <a href={`/api/uploads/${r.id}/file`} target="_blank" rel="noreferrer">
                    {r.fileName}
                  </a>
                  <div className="muted small">
                    {new Date(r.createdAt).toLocaleString()}
                    {r.method && ` · read by ${({ ai: "Claude", claude: "Claude", openai: "OpenAI", rules: "rule parser", manual: "pasted AI reply" } as Record<string, string>)[r.method] ?? r.method}`}
                  </div>
                </td>
                <td>
                  <span className={`badge ${r.status === "done" ? "ok" : r.status === "failed" ? "danger" : "info"}`}>{r.status === "processing" ? "reading…" : r.status}</span>
                </td>
                <td>
                  {r.status === "done" && (
                    <>
                      <Link href={r.topicId ? `/admin/topics/${r.topicId}` : "/admin/unsorted"}>
                        {r.mcqAdded} MCQ · {r.cqAdded} CQ added
                      </Link>
                      {(r.duplicates > 0 || r.skipped > 0) && (
                        <div className="muted small">
                          {r.duplicates > 0 && `${r.duplicates} duplicate(s) skipped`}
                          {r.duplicates > 0 && r.skipped > 0 && " · "}
                          {r.skipped > 0 && `${r.skipped} incomplete item(s) ignored`}
                        </div>
                      )}
                      {r.mcqAdded + r.cqAdded + r.duplicates === 0 && <div className="muted small">No questions found.</div>}
                    </>
                  )}
                  {r.status === "failed" && <span className="text-danger small">{r.error}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </div>
    </section>
    </>
  );
}
