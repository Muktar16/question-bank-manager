# Question Bank Reader

A question bank for HSC (and later SSC, BCS…) with an admin panel and a reader that looks like a printed book.

- **Admins** build the bank: Class/Semester → Subject → Topics (nested to any depth, e.g. *Chapter 2 → Part 1: Atomic Models*) → MCQ and CQ questions. Questions can be typed in one at a time or imported in bulk from images, PDFs or text.
- **Readers** pick a subject and topic and read its questions on paper-like pages (A4 on desktop, a smaller one-column page on phones). Swiping a finger across a question number draws a pen stroke that marks it as read. Tapping it draws a tick. The marks are still there on the next visit.

## Setup

```bash
npm install
cp .env.example .env.local        # then edit if needed
docker compose up -d              # Postgres 17 on localhost:5433
npm run db:migrate                # create tables
npm run dev                       # http://localhost:3000  (admin: /admin)
```

To read **images and scanned PDFs**, add a Claude API key to `.env.local`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Without a key, pasted text, `.txt` files and text-based PDFs are still read by the built-in rule parser. Images and scanned PDFs are marked as failed, with a message explaining why.

## How classification works

| Mode | When | How |
|---|---|---|
| Claude (`claude-opus-5-5`) | `ANTHROPIC_API_KEY` is set | The file (image, PDF or text) goes to Claude with a JSON schema. Claude transcribes each question exactly as printed, in Bangla or English, writing formulae in LaTeX between `$…$`. It labels each one `mcq` or `cq` and returns the options or the (a)–(d) parts with marks. It also returns the answer key if the paper has one, the subject, the board and year if printed, and a text description of any figure. |
| Rule parser | No key | Splits text at numbered questions (`1.`, `১।`) and finds labels `(a)`–`(d)` or `(ক)`–`(ঘ)`. If 3 or more labelled items end in a marks number (1–4), the question is a CQ. Otherwise 3–4 short items make it an MCQ. Picks up `Ans: b` or `উত্তর: খ` lines as the answer. |

Every question is fingerprinted (case and whitespace ignored), so uploading the same paper twice doesn't create duplicates.

Uploads are processed in the background after the request returns (`after()` in the route handler). The upload page checks for status updates every 2 seconds.

## Screens

Reader (no login):

- `/`: library of classes and their subjects
- `/subjects/[id]`: contents page, the topic tree with MCQ/CQ counts
- `/read/[topicId]/mcq|cq`: the reader. Reading a chapter includes its parts, each under its own heading. Questions can carry real figures (uploaded images) and typeset maths — write `$x^2$` or `$$\frac{a}{b}$$` in any stem, option, part or explanation and KaTeX renders it.
  - **Read marks**: swipe across a question number to strike it with a pen stroke, or tap to draw a tick. Tap a marked number to erase it (there's an Undo). Marks are kept in the browser's `localStorage` (`src/components/reader/marks.ts`), so they belong to that device until accounts exist.
  - Filter by *All / Not marked / Marked*, search, and a progress bar.
  - MCQ: tap the answer circles, **Check answers** for a score, 👁 shows the answer key together with each question's explanation (ব্যাখ্যা).
  - Print / save as PDF.

Admin (`/admin`) is a standard dashboard (sidebar, cards, tables), separate from the reader's paper look. Its styles are in `src/app/admin/admin.css`:

- `/admin`: classes and their subjects. Add, rename, reorder (↑ ↓) and delete them.
- `/admin/subjects/[id]`: the topic tree. Add chapters, and parts inside chapters.
- `/admin/topics/[id]`: sub-topics, plus the MCQ / CQ tabs with that topic's questions. Add, edit, reorder and delete questions here. After you add a question the form clears and keeps the topic and source, ready for the next one. CQ parts default to ক খ গ ঘ with 1/2/3/4 marks.
  - Each question takes a board (Dhaka, Rajshahi, …), a year, a free-text source, an MCQ explanation, a figure note and figure images (shown in the reader; the note is the fallback until an image is uploaded).
- `/admin/unsorted`: questions without a topic: bulk imports with no topic chosen, and questions whose topic was deleted. Tick them and file them under a topic.
- `/admin/upload`: bulk import from images / PDF / text into a chosen topic. Uses Claude when a key is set (see below).

Deleting a class, subject or topic deletes everything below it in the catalogue. Its questions are **not** deleted: they move to Unsorted.

## Structure

```
src/db/schema.ts               levels → subjects → topics (tree) → questions + question_figures; uploads
                               questions has one row per question: `type` + JSON `body`
                               (MCQ options/answer, CQ parts) plus board/year, explanation and figure note.
                               Figures are real images, stored as bytes in `question_figures` and served by
                               /api/figures/[id]/file. A new question type needs a new body shape, form and
                               reader, not a new table.
src/lib/catalog.ts             topic tree, breadcrumbs, descendants, topic picker data
src/lib/boards.ts              the nine boards, and board/year parsing out of free text
src/lib/questions.ts           validation and duplicate fingerprint
src/app/admin/actions.ts       all admin Server Actions
src/lib/extract/claude.ts      Claude call with structured output
src/lib/extract/rules.ts       offline text parser
src/lib/extract/process.ts     extract → validate → dedupe → save
src/app/api/uploads/           POST upload, GET status, GET original file
src/components/admin/          node controls, question form, topic picker
src/components/reader/         ReaderShell (viewer chrome), usePaginate (A4 / pocket page packing),
                               McqReader, CqReader, MarkNum (pen-mark gesture), marks (storage),
                               MathText (KaTeX), shared (figure block, explanation, source line)
```

## Deploy for free (Vercel + Neon)

1. **Database: [Neon](https://neon.tech)** (free Postgres). Create a project and copy its **pooled** connection string (`postgres://…-pooler…/neondb?sslmode=require`).
2. **Create the tables on Neon** from your machine:
   ```bash
   DATABASE_URL="<neon connection string>" npx drizzle-kit migrate
   ```
3. **Code: push to GitHub** (a private repo is fine).
4. **App: [Vercel](https://vercel.com)** (free Hobby plan) → *Add New Project* → import the repo. Under *Environment Variables* add:
   - `DATABASE_URL`: the Neon connection string
   - `ADMIN_PASSWORD`: a long password (required, or admin stays locked)
   - `ANTHROPIC_API_KEY`: optional, only needed to import images or scans
5. Deploy. Every later `git push` redeploys automatically.

Limits of the free plans:
- Vercel functions accept request bodies of at most 4.5 MB, so imports must be smaller than that (split big PDFs). Figure uploads ride along the same cap — at most 4 images per save.
- Neon's free database holds 0.5 GB, and uploaded files and question figures are stored in it. When figures outgrow that, `question_figures` is the one table to swap for blob storage.
- Neon pauses when idle, so the first request after a quiet period takes a second or two.

## Notes

- `/admin` is protected by one shared password, `ADMIN_PASSWORD`. `src/proxy.ts` guards the pages and the import API, and every admin Server Action checks the session too. In production with no `ADMIN_PASSWORD`, admin is locked. In development with no `ADMIN_PASSWORD`, admin is open.
- Read marks live in `localStorage`. When readers get accounts, change only `src/components/reader/marks.ts` to sync with the server.
- Background processing uses `after()`, which runs inside the web server process. That works for `next start` on your own server. On serverless hosting, move processing to a job queue.
- Very long PDFs (hundreds of questions) can exceed what one Claude response can hold. Split them into smaller files.
