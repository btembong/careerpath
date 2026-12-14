import { BadRequestException } from '@nestjs/common';

/**
 * Structured questions in lesson quizzes: a stem, then parts (a), (b), (c)… each with its own marks and marking
 * scheme. Like written (essay) answers they're marked by the teacher; the question's points are the parts' marks.
 */
export interface Part { label: string; text: string; marks: number; markScheme: string }

/** Marked by the teacher, not automatically */
export const isHandMarked = (type: string) => type === 'WRITTEN' || type === 'STRUCTURED';

export const partsOf = (json: unknown): Part[] => (Array.isArray(json) ? json : []).map((p: any, i) => ({
  label: String(p?.label ?? `(${String.fromCharCode(97 + i)})`), text: String(p?.text ?? ''), marks: Number(p?.marks) || 0, markScheme: String(p?.markScheme ?? ''),
}));

/** Parts as students see them: no marking scheme */
export const partsForStudents = (json: unknown) => partsOf(json).map(({ label, text, marks }) => ({ label, text, marks }));

/** A structured answer is a list of texts, one per part, sent as JSON text (the quiz stores one text per question) */
export function partAnswers(given: unknown): string[] {
  if (Array.isArray(given)) return given.map(x => String(x ?? ''));
  if (typeof given === 'string' && given.trim().startsWith('[')) {
    try { const v = JSON.parse(given); if (Array.isArray(v)) return v.map(x => String(x ?? '')); } catch { /* not a list */ }
  }
  return typeof given === 'string' && given ? [given] : [];
}

/** Checks the parts a teacher wrote: 1 to 10, each with a question, 1 to 50 marks and a marking scheme */
export function cleanParts(input: unknown): Part[] {
  if (!Array.isArray(input) || !input.length) throw new BadRequestException('A structured question needs at least one part');
  if (input.length > 10) throw new BadRequestException('Up to 10 parts');
  return input.map((p: any, i) => {
    const label = String(p?.label ?? '').trim().slice(0, 12) || `(${String.fromCharCode(97 + i)})`;
    const text = String(p?.text ?? '').trim();
    const marks = Math.round(Number(p?.marks));
    const markScheme = String(p?.markScheme ?? '').trim();
    if (!text) throw new BadRequestException(`Write the question for part ${label}`);
    if (!Number.isFinite(marks) || marks < 1 || marks > 50) throw new BadRequestException(`Part ${label} needs 1 to 50 marks`);
    if (!markScheme) throw new BadRequestException(`Add the marking scheme for part ${label}`);
    return { label, text: text.slice(0, 2000), marks, markScheme: markScheme.slice(0, 2000) };
  });
}
