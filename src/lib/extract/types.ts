import * as z from "zod/v4";

/**
 * Shape Claude returns for each question it finds. One flat object for both
 * types (options for MCQ, parts for CQ) keeps the JSON schema simple.
 */
export const ExtractedQuestionSchema = z.object({
  type: z.enum(["mcq", "cq"]),
  subject: z.string().nullable(),
  topic: z.string().nullable(),
  source: z.string().nullable(),
  board: z.string().nullable(),
  year: z.number().int().nullable(),
  stem: z.string(),
  options: z.array(z.string()),
  answerIndex: z.number().int().nullable(),
  parts: z.array(
    z.object({
      label: z.string(),
      text: z.string(),
      marks: z.number().int().nullable(),
      solution: z.string().nullable(),
    }),
  ),
  hasFigure: z.boolean(),
  figureDescription: z.string().nullable(),
});

export const ExtractionSchema = z.object({
  questions: z.array(ExtractedQuestionSchema),
});

export type ExtractedQuestion = z.infer<typeof ExtractedQuestionSchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;

export type ExtractInput =
  | { kind: "image"; mimeType: string; data: Buffer }
  | { kind: "pdf"; data: Buffer }
  | { kind: "text"; text: string };
