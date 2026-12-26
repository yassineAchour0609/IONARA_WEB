'use client';
import { useEffect, useState, type RefObject } from 'react';
import { accentOf } from './accent.mjs';
import { coverColor } from './covers';

const DEFAULT_TINT = '#2a3350';
// Colours read from the images themselves, kept for the whole visit.
const read = new Map<string, string>();

function readColor(img: HTMLImageElement) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 24; canvas.height = 30;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 24, 30);
    return accentOf(ctx.getImageData(0, 0, 24, 30).data, 4);
  } catch { return DEFAULT_TINT; } // image of another site: its pixels cannot be read
}

/**
 * Accent colour of a product image. The covers of the shop have theirs recorded (covers.json); for an image
 * uploaded in the admin panel it is read from the <img> that shows it, once that image has loaded.
 */
export function useTint(image: string, shownBy: RefObject<HTMLImageElement | null>) {
  const known = coverColor(image);
  const [, refresh] = useState(0);
  useEffect(() => {
    const img = shownBy.current;
    if (known || !img || read.has(image)) return;
    const update = () => { if (!img.naturalWidth) return; read.set(image, readColor(img)); refresh(n => n + 1); };
    if (img.complete) { update(); return; }
    img.addEventListener('load', update, { once: true });
    return () => img.removeEventListener('load', update);
  }, [image, known, shownBy]);
  return known || read.get(image) || DEFAULT_TINT;
}
