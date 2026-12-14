import { BadRequestException } from '@nestjs/common';

/** A picture on a question or an answer choice: our uploads (and pictures imported from WordPress) are https links */
export function cleanImageUrl(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (!/^https:\/\/[^\s"'<>]{1,900}$/.test(s)) throw new BadRequestException('A picture must be an uploaded image');
  return s;
}

/** An answer choice: words, a picture, or both */
export interface Choice { id: string; text: string; imageUrl?: string }

const LETTERS = 'abcdefgh';

/** Answer choices as saved: up to 8, each with words or a picture */
export function cleanOptions(v: unknown): Choice[] {
  if (!Array.isArray(v) || v.length > 8) throw new BadRequestException('options must be a list of up to 8 choices');
  return v.map((o: any, i) => {
    const id = String(o?.id ?? '').trim().slice(0, 4) || LETTERS[i];
    const text = String(o?.text ?? '').trim().slice(0, 1000);
    const imageUrl = cleanImageUrl(o?.imageUrl);
    if (!text && !imageUrl) throw new BadRequestException(`Answer ${id.toUpperCase()} needs words or a picture`);
    return { id, text, ...(imageUrl && { imageUrl }) };
  });
}

/** A choice in words, for lists and marking: a picture-only choice reads "Answer B (picture)" */
export function choiceLabel(options: unknown, id: string | null | undefined): string | null {
  if (id == null) return null;
  const o = Array.isArray(options) ? (options as Choice[]).find(x => x?.id === id) : null;
  if (!o) return id;
  return o.text || `Answer ${id.toUpperCase()} (picture)`;
}
