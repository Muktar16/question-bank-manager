import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ExtractionSchema, type ExtractInput, type Extraction } from "./types";

const MODEL = "claude-opus-5-5";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export function aiAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

const SYSTEM_PROMPT = `You read exam question papers (mostly Bangladeshi HSC/SSC board papers, in Bangla or English) and turn them into structured records for a question bank.

Classify every question you find as one of two types:

- "mcq": a multiple-choice question: a stem plus answer choices (usually four, labelled a-d or ক-ঘ). This includes multiple-completion questions (statements i, ii, iii followed by choices such as "i and ii") and situation-based MCQs where several questions share one stimulus. For a shared stimulus, repeat the stimulus at the start of each question's stem so every record stands alone.
- "cq": a creative (structured) question: a stimulus (passage, data, table, figure, equation) followed by sub-questions, usually (a)-(d) or (ক)-(ঘ) worth 1, 2, 3 and 4 marks. Short or broad questions that have labelled sub-parts are also "cq".

How to fill each record:
- Transcribe text exactly as printed, in its original language. Do not translate, correct, solve, or invent content.
- Write maths, chemistry notation and other formulae in LaTeX between dollar signs, e.g. $x^2 + 3x$, $\frac{a}{b}$, $H_2SO_4$, $\int_0^1 f(x)\,dx$. Keep short symbols that read fine as text (√, π, °, %, →, ≤) as plain text instead.
- mcq: put only the choice text in "options", without the a)/ক) label. Fill "answerIndex" (0 for the first choice) only when the document itself marks or lists the correct answer; otherwise null. Leave "parts" empty.
- cq: put the stimulus in "stem" and each sub-question in "parts" with its label as printed (a, b, c, d or ক, খ, গ, ঘ) and its marks if printed. If the document prints a worked solution or answer for a part, transcribe it in that part's "solution" (formulae in LaTeX between $…$); otherwise null. Leave "options" empty and "answerIndex" null.
- If a question depends on a figure, diagram or graph, set "hasFigure" to true and describe it in "figureDescription" in enough detail (labels, values, connections) that a student could follow the question without the picture.
- "subject": the subject and paper if the document shows it or the content makes it unambiguous (e.g. "Physics 1st Paper", "ICT", "রসায়ন ২য় পত্র"); otherwise null. "topic": the chapter or topic if clear; otherwise null.
- "source": the school, exam or guide name printed with the question, if any (e.g. "Notre Dame College", "HSC Test Paper 2024"); otherwise null. "board": the education board that set the question ("Dhaka", "Rajshahi", "Chattogram"…) in English; otherwise null. "year": the exam year as a number; otherwise null.
- Skip instructions, page headers and footers, page numbers, answer sheets and anything that is not a question. A separate answer-key table should only be used to fill answerIndex.
- If a question is cut off at the edge of the page, include what is visible.
- If there are no questions, return an empty list.`;

function inputBlock(input: ExtractInput): Anthropic.Beta.BetaContentBlockParam {
  switch (input.kind) {
    case "image":
      return {
        type: "image",
        source: {
          type: "base64",
          media_type: input.mimeType as (typeof IMAGE_TYPES)[number],
          data: input.data.toString("base64"),
        },
      };
    case "pdf":
      return {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: input.data.toString("base64") },
      };
    case "text":
      return { type: "text", text: `<document>\n${input.text}\n</document>` };
  }
}

export async function extractWithClaude(input: ExtractInput): Promise<Extraction> {
  const client = new Anthropic();
  const format = betaZodOutputFormat(ExtractionSchema);

  let message: Anthropic.Beta.BetaMessage;
  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      // If a safety classifier declines, the API retries on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            inputBlock(input),
            { type: "text", text: "Extract every question from this document." },
          ],
        },
      ],
    });
    message = await stream.finalMessage();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new Error("Claude API key is missing or invalid (check ANTHROPIC_API_KEY).");
    } else if (err instanceof Anthropic.RateLimitError) {
      throw new Error("Claude API rate limit reached. Try again in a minute.");
    } else if (err instanceof Anthropic.BadRequestError) {
      throw new Error(`Claude could not read this file: ${err.message}`);
    } else if (err instanceof Anthropic.APIError) {
      throw new Error(`Claude API error ${err.status ?? ""}: ${err.message}`);
    }
    throw err;
  }

  if (message.stop_reason === "refusal") {
    throw new Error("Claude declined to process this file.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("This document has too many questions for one pass. Split it into smaller files.");
  }

  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return format.parse(text);
}
