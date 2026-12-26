'use client';
import { ExternalLink, Info, MessageCircle } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { GUIDES, GUIDE_GROUPS, type GuideId } from '@/lib/guides';

export function GuideSteps({ id }: { id: GuideId }) {
  const s = useShop();
  const guide = GUIDES[id];
  const { steps, notes } = guide[s.locale];
  return <div className="guide-body">
    <ol className="guide-steps">{steps.map((step, i) => <li key={i}><span aria-hidden="true">{i + 1}</span><p>{step}</p></li>)}</ol>
    <div className="guide-notes">
      <strong><Info size={16} aria-hidden="true" />{s.t('guideNote')}</strong>
      <ul>{notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
    </div>
    {guide.link && <a className="text-link" href={guide.link} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />{s.t('guideOfficial')}</a>}
  </div>;
}

export function GuidesPage() {
  const s = useShop();
  return <section className="container section guides-page">
    <div className="page-heading">
      <h1>{s.t('guidesTitle')}</h1>
      <p>{s.t('guidesIntro')}</p>
    </div>
    <div className="legal-layout">
      <nav className="legal-toc" aria-label={s.t('guidesTitle')}>
        <ul>{GUIDE_GROUPS.flatMap(group => group.ids).map(id => <li key={id}><a href={'#' + id}>{GUIDES[id][s.locale].title}</a></li>)}</ul>
      </nav>
      <div className="guide-groups">
        {GUIDE_GROUPS.map(group => <section key={group.name} aria-labelledby={'guides-' + group.name}>
          <h2 id={'guides-' + group.name} className="guide-group-title"><img src={group.icon} alt="" width="24" height="24" />{group.name}</h2>
          {group.ids.map(id => <article key={id} id={id} className="guide-card"><h3>{GUIDES[id][s.locale].title}</h3><GuideSteps id={id} /></article>)}
        </section>)}
        <div className="guide-help">
          <p>{s.t('guidesHelp')}</p>
          <a className="button primary" href={'https://wa.me/' + (s.config.whatsapp || '')} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden="true" />{s.t('contactWhatsapp')}</a>
        </div>
      </div>
    </div>
  </section>;
}
