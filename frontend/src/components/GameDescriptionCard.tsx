'use client';
import { useState } from 'react';
import { FileText } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import type { GameDescription } from '@/types';

/** Product page section: genres, story and key features of the game sold. */
export function GameDescriptionCard({ title, platform, details }: { title: string; platform: string; details: GameDescription }) {
  const s = useShop();
  const [open, setOpen] = useState(true);
  const text = details[s.locale];
  return <article className="pdp-card" id="description">
    <h2><FileText size={20} aria-hidden="true" />{s.t('descriptionTitle')}</h2>
    <div className="game-desc">
      <h3><bdi>{title} ({platform})</bdi></h3>
      <ul className="game-desc-tags">{text.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
      <p>{text.intro}</p>
      <div className="game-desc-more" id="description-more" hidden={!open}>
        <h4>{s.t('keyFeatures')}</h4>
        <ul className="game-desc-features">{text.features.map(f => <li key={f.title}><strong>{f.title}{s.locale === 'fr' ? ' :' : ':'}</strong> {f.text}</li>)}</ul>
        <p>{text.outro}</p>
      </div>
      <button type="button" className="game-desc-toggle" aria-expanded={open} aria-controls="description-more" onClick={() => setOpen(!open)}>{s.t(open ? 'readLess' : 'readMore')}</button>
    </div>
  </article>;
}
