// One-off: fill source_board / source_year for questions that only have the
// free-text source ("Dhaka Board 2023 · Test Paper"). Mirrors src/lib/boards.ts.
// Usage: DATABASE_URL=postgres://… node scripts/backfill-source.mjs
//        (reads .env.local automatically when the variable is not set)
import { readFileSync } from "node:fs";
import { Client } from "pg";

if (!process.env.DATABASE_URL) {
  try {
    const m = readFileSync(".env.local", "utf8").match(/^DATABASE_URL=(.+)$/m);
    if (m) process.env.DATABASE_URL = m[1].trim();
  } catch {
    /* no .env.local; the check below reports it */
  }
}
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL to the database you want to backfill.");
  process.exit(1);
}

const BOARDS = [
  "Dhaka",
  "Rajshahi",
  "Cumilla",
  "Jashore",
  "Chattogram",
  "Barishal",
  "Sylhet",
  "Dinajpur",
  "Mymensingh",
];
const BANGLA = {
  "ঢাকা": "Dhaka",
  "রাজশাহী": "Rajshahi",
  "কুমিল্লা": "Cumilla",
  "যশোর": "Jashore",
  "চট্টগ্রাম": "Chattogram",
  "বরিশাল": "Barishal",
  "সিলেট": "Sylhet",
  "দিনাজপুর": "Dinajpur",
  "ময়মনসিংহ": "Mymensingh",
};

function matchBoard(text) {
  const lower = text.toLowerCase();
  for (const b of BOARDS) if (lower.includes(b.toLowerCase())) return b;
  for (const [bn, en] of Object.entries(BANGLA)) if (text.includes(bn)) return en;
  return null;
}

function matchYear(text) {
  const m = text.match(/\b(19[0-9]{2}|20[0-3][0-9])\b/);
  return m ? Number(m[1]) : null;
}

const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

const { rows } = await db.query(
  "SELECT id, source FROM questions WHERE source IS NOT NULL AND source_board IS NULL AND source_year IS NULL",
);
let updated = 0;
for (const row of rows) {
  const board = matchBoard(row.source);
  const year = matchYear(row.source);
  if (!board && !year) continue;
  await db.query("UPDATE questions SET source_board = $1, source_year = $2 WHERE id = $3", [board, year, row.id]);
  updated++;
}
console.log(`Backfilled ${updated} of ${rows.length} question(s).`);
await db.end();
