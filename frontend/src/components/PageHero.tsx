'use client';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import type { Product } from '@/types';
import { coverSrc } from '@/lib/covers';
import { useTint } from '@/lib/useTint';

/** Title band of a page, lit by the covers it is about. The covers are decoration and only show on wide screens. */
export function PageHero({ title, text, products, children }: { title: string; text: string; products: Product[]; children?: ReactNode }) {
  const shown = products.slice(0, 5);
  const first = useRef<HTMLImageElement>(null);
  const tint = useTint(shown[0]?.image || '', first);
  return <header className="page-hero" style={{ '--tint': tint } as CSSProperties}>
    <div className="page-heading">
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
    {shown.length >= 3 && <div className="page-hero-covers" aria-hidden="true">
      {shown.map((p, i) => <img key={p.slug} ref={i === 0 ? first : undefined} src={coverSrc(p.image)} alt="" width="160" height="200" />)}
    </div>}
  </header>;
}
