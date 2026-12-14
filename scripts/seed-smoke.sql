-- Smoke-test seed: one chain down to a math-y MCQ with a figure.
INSERT INTO levels (id, name) VALUES ('11111111-1111-4111-8111-111111111111', 'HSC')
ON CONFLICT (id) DO NOTHING;

INSERT INTO subjects (id, level_id, name) VALUES
  ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'Chemistry 1st Paper')
ON CONFLICT (id) DO NOTHING;

INSERT INTO topics (id, subject_id, name) VALUES
  ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', 'Atomic Structure')
ON CONFLICT (id) DO NOTHING;

INSERT INTO questions (id, topic_id, type, stem, body, source, source_board, source_year, explanation, has_figure, figure_note, position, content_hash)
VALUES (
  '44444444-4444-4444-8444-444444444444',
  '33333333-3333-4333-8333-333333333333',
  'mcq',
  'Bohr model অনুসারে $E_n = -\frac{13.6}{n^2}$ eV। n = 2 হলে শক্তি কত?',
  '{"options": ["-3.4 eV", "-6.8 eV", "-13.6 eV", "-1.7 eV"], "answer": 0}'::jsonb,
  'Test Paper',
  'Dhaka',
  2023,
  '$E_2 = -\frac{13.6}{4} = -3.4$ eV। তাই সঠিক উত্তর (ক)।',
  true,
  'Energy level diagram',
  1,
  'smoke-test-hash-1'
) ON CONFLICT (content_hash) DO NOTHING;

INSERT INTO question_figures (id, question_id, caption, mime_type, size, data, position)
VALUES (
  '55555555-5555-4555-8555-555555555555',
  '44444444-4444-4444-8444-444444444444',
  'Energy levels',
  'image/png',
  70,
  decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
  0
) ON CONFLICT (id) DO NOTHING;

INSERT INTO questions (id, topic_id, type, stem, body, position, content_hash)
VALUES (
  '66666666-6666-4666-8666-666666666666',
  '33333333-3333-4333-8333-333333333333',
  'cq',
  'নিচের উদ্দীপকটি পড়ে প্রশ্নের উত্তর দাও: $2H_2 + O_2 \rightarrow 2H_2O$',
  '{"parts": [{"label": "ক", "text": "বিক্রিয়াটি কী?", "marks": 1}, {"label": "খ", "text": "নির্দেশক চিত্র ব্যাখ্যা কর।", "marks": 2}], "answer": null}'::jsonb,
  1,
  'smoke-test-hash-2'
) ON CONFLICT (content_hash) DO NOTHING;
