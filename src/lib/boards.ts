/**
 * The nine boards that print HSC/SSC question papers, shared by the admin form
 * and the import parser. Names are stored and shown in English (guidebook
 * convention, e.g. "[Dhaka Board 2023]"); Bangla spellings are recognised too.
 */
export const BOARDS = [
  "Dhaka",
  "Rajshahi",
  "Cumilla",
  "Jashore",
  "Chattogram",
  "Barishal",
  "Sylhet",
  "Dinajpur",
  "Mymensingh",
] as const;

export type Board = (typeof BOARDS)[number];

const BANGLA: Record<string, Board> = {
  ঢাকা: "Dhaka",
  রাজশাহী: "Rajshahi",
  কুমিল্লা: "Cumilla",
  যশোর: "Jashore",
  চট্টগ্রাম: "Chattogram",
  বরিশাল: "Barishal",
  সিলেট: "Sylhet",
  দিনাজপুর: "Dinajpur",
  ময়মনসিংহ: "Mymensingh",
};

/** Reads a board name (either language) out of free text, or returns null. */
export function matchBoard(text: string): Board | null {
  const lower = text.toLowerCase();
  for (const b of BOARDS) if (lower.includes(b.toLowerCase())) return b;
  for (const [bn, en] of Object.entries(BANGLA)) if (text.includes(bn)) return en;
  return null;
}

/** Reads an exam year (1990–2035, so page numbers don't match) out of free text. */
export function matchYear(text: string): number | null {
  const m = text.match(/\b(19[0-9]{2}|20[0-3][0-9])\b/);
  return m ? Number(m[1]) : null;
}
