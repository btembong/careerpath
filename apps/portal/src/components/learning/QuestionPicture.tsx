'use client';
import { useEffect, useState } from 'react';

/**
 * A question's diagram or an answer's picture. Tapping it opens it full size (diagrams are often too small to read
 * on a phone); Esc, the close button or a tap outside closes it.
 */
export function QuestionPicture({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  return (
    <>
      <button type="button" onClick={e => { e.stopPropagation(); setOpen(true); }} aria-label={`Enlarge: ${alt}`}
        className={`block max-w-full cursor-zoom-in overflow-hidden rounded-lg border border-black/10 bg-white ${className}`}>
        <img src={src} alt={alt} loading="lazy" className="block max-h-[inherit] max-w-full object-contain" />
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={alt} onClick={() => setOpen(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4">
          <img src={src} alt={alt} className="max-h-full max-w-full rounded-lg bg-white object-contain" />
          <button type="button" onClick={() => setOpen(false)} className="absolute right-4 top-4 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-bold text-white hover:bg-white/25">Close</button>
        </div>
      )}
    </>
  );
}
