import "server-only";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { ExtractionSchema, type ExtractInput, type Extraction } from "./types";

/**
 * The OpenAI provider for bulk import — same contract as extractWithClaude:
 * one document in, every question out, structured by the shared zod schema.
 * Images and PDFs go as native attachments; text is wrapped like the Claude
 * prompt expects.
 */

const MODEL = process.env.OPENAI_MODEL ?? "gpt-4o";
const MAX_OUTPUT_TOKENS = 16384;

export function openaiAvailable(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

function inputBlocks(input: ExtractInput): OpenAI.Chat.Completions.ChatCompletionContentPart[] {
  switch (input.kind) {
    case "image":
      return [
        {
          type: "image_url",
          image_url: { url: `data:${input.mimeType};base64,${input.data.toString("base64")}` },
        },
      ];
    case "pdf":
      return [
        {
          type: "file",
          file: { filename: "paper.pdf", file_data: `data:application/pdf;base64,${input.data.toString("base64")}` },
        },
      ];
    case "text":
      return [{ type: "text", text: `<document>\n${input.text}\n</document>` }];
  }
}

export async function extractWithOpenai(input: ExtractInput): Promise<Extraction> {
  const client = new OpenAI();

  let message: OpenAI.Chat.Completions.ChatCompletion;
  try {
    message = await client.chat.completions.create({
      model: MODEL,
      max_completion_tokens: MAX_OUTPUT_TOKENS,
      response_format: zodResponseFormat(ExtractionSchema, "extraction"),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [...inputBlocks(input), { type: "text", text: "Extract every question from this document." }],
        },
      ],
    });
  } catch (err) {
    if (err instanceof OpenAI.AuthenticationError) {
      throw new Error("OpenAI API key is missing or invalid (check OPENAI_API_KEY).");
    }
    if (err instanceof OpenAI.RateLimitError) {
      throw new Error("OpenAI rate limit reached. Try again in a minute.");
    }
    if (err instanceof OpenAI.BadRequestError) {
      throw new Error(`OpenAI could not read this file: ${err.message}`);
    }
    if (err instanceof OpenAI.APIError) {
      throw new Error(`OpenAI API error ${err.status ?? ""}: ${err.message}`);
    }
    throw err;
  }

  if (message.choices[0]?.finish_reason === "length") {
    throw new Error("This document has too many questions for one response. Split it into smaller files.");
  }

  const text = message.choices[0]?.message.content ?? "";
  return JSON.parse(text) as Extraction;
}

const SYSTEM_PROMPT = `You read exam question papers (mostly Bangladeshi HSC/SSC board papers, in Bangla or English) and turn them into structured records for a question bank.

Classify every question you find as one of two types:

- "mcq": a multiple-choice question: a stem plus answer choices (usually four, labelled a-d or ক-ঘ). This includes multiple-completion questions (statements i, ii, iii followed by choices such as "i and ii") and situation-based MCQs where several questions share one stimulus. For a shared stimulus, repeat the stimulus at the start of each question's stem so every record stands alone.
- "cq": a creative (structured) question: a stimulus (passage, data, table, figure, equation) followed by sub-questions, usually (a)-(d) or (ক)-(ঘ) worth 1, 2, 3 and 4 marks. Short or broad questions that have labelled sub-parts are also "cq".

How to fill each record:
- Transcribe text exactly as printed, in its original language. Do not translate, correct, solve, or invent content.
- Write maths, chemistry notation and other formulae in LaTeX between dollar signs, e.g. $x^2 + 3x$, $\\frac{a}{b}$, $H_2SO_4$, $\\int_0^1 f(x)\\,dx$. Keep short symbols that read fine as text (√, π, °, %, →, ≤) as plain text instead.
- mcq: put only the choice text in "options", without the a)/ক) label. Fill "answerIndex" (0 for the first choice) only when the document itself marks or lists the correct answer; otherwise null. Leave "parts" as an empty list.
- cq: put the stimulus in "stem" and each sub-question in "parts" with its label as printed (a, b, c, d or ক, খ, গ, ঘ) and its marks if printed. If the document prints a worked solution or answer for a part, transcribe it in that part's "solution" (formulae in LaTeX between $…$); otherwise null. Leave "options" as an empty list and "answerIndex" null.
- If a question depends on a figure, diagram or graph, set "hasFigure" to true and describe it in "figureDescription" in enough detail (labels, values, connections) that a student could follow the question without the picture.
- "subject": the subject and paper if the document shows it or the content makes it unambiguous (e.g. "Physics 1st Paper", "ICT", "রসায়ন ২য় পত্র"); otherwise null. "topic": the chapter or topic if clear; otherwise null.
- "source": the school, exam or guide name printed with the question, if any (e.g. "Notre Dame College", "HSC Test Paper 2024"); otherwise null. "board": the education board that set the question ("Dhaka", "Rajshahi", "Chattogram"…) in English; otherwise null. "year": the exam year as a number; otherwise null.
- Skip instructions, page headers and footers, page numbers, answer sheets and anything that is not a question. A separate answer-key table should only be used to fill answerIndex.
- If a question is cut off at the edge of the page, include what is visible.
- If there are no questions, return an empty list.`;
