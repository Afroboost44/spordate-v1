'use client';

/**
 * 184 — LES TIROIRS : fermés par défaut, un seul ouvert à la fois ; les explications derrière le « i » du tiroir ouvert.
 * Même comportement que sur afroboost.com. Clavier : flèches, Début, Fin entre les titres ; Échap ferme le tiroir ouvert.
 */
import { useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Calendar, ChevronDown, ChevronRight, CreditCard, Gift, Info, LayoutGrid, Send, Shield, SlidersVertical, User, type LucideIcon } from 'lucide-react';
import { dansLaLangue, type Icone, type Outil, type Tiroir } from '@/lib/plus/tiroirs';

const ICONES: Record<Icone, LucideIcon> = {
  calendar: Calendar, card: CreditCard, grid: LayoutGrid, gift: Gift, send: Send, settings: SlidersVertical, shield: Shield, user: User,
};
const EXPLIQUER = ['Expliquer', 'Explain', 'Erklären'] as const;
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white';

export function Tiroirs({ tiroirs, langue, onDeconnexion, ouvertAuDepart = '', expliqueAuDepart = false }: {
  tiroirs: Tiroir[]; langue: string; onDeconnexion: () => void; ouvertAuDepart?: string; expliqueAuDepart?: boolean;
}) {
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  const [explique, setExplique] = useState(expliqueAuDepart);
  const basculer = (id: string) => { setOuvert((x) => (x === id ? '' : id)); setExplique(false); };

  const clavier = (ev: KeyboardEvent<HTMLDivElement>) => {
    const titres = Array.from(ev.currentTarget.querySelectorAll<HTMLButtonElement>('[data-poignee]'));
    if (ev.key === 'Escape' && ouvert) {
      ev.stopPropagation();
      titres.find((t) => t.dataset.poignee === ouvert)?.focus();
      basculer(ouvert);
      return;
    }
    const n = titres.indexOf(ev.target as HTMLButtonElement);
    const vers: Record<string, number> = { ArrowDown: n + 1, ArrowUp: n - 1, Home: 0, End: titres.length - 1 };
    if (n < 0 || !(ev.key in vers)) return;
    ev.preventDefault();
    titres[(vers[ev.key] + titres.length) % titres.length].focus();
  };

  return (
    <div data-testid="tiroirs" onKeyDown={clavier} className="text-white">
      {tiroirs.map((g) => {
        const on = ouvert === g.id;
        const Icone = ICONES[g.icone];
        const titre = dansLaLangue(g.label, langue);
        return (
          <section key={g.id} className="border-b border-white/10">
            <div className="relative">
              <button type="button" data-poignee={g.id} aria-expanded={on} aria-controls={`tiroir-${g.id}`} onClick={() => basculer(g.id)}
                className={`flex min-h-[60px] w-full items-center gap-3.5 px-2.5 py-2 text-left text-base font-semibold ${on ? 'pr-20' : ''} ${FOCUS}`}>
                <Icone className={`h-5 w-5 shrink-0 ${on ? 'text-accent' : 'text-white/70'}`} strokeWidth={1.7} aria-hidden="true" />
                <span className="min-w-0 flex-1">{titre}</span>
                <ChevronDown className={`absolute right-2.5 h-[18px] w-[18px] text-white/60 motion-safe:transition-transform ${on ? 'rotate-180' : ''}`} strokeWidth={1.7} aria-hidden="true" />
              </button>
              {on && (
                <button type="button" data-testid={`info-${g.id}`} aria-expanded={explique} aria-label={`${dansLaLangue(EXPLIQUER, langue)} ${titre}`}
                  onClick={() => setExplique((v) => !v)}
                  className={`absolute right-9 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center ${explique ? 'text-white' : 'text-white/60'} ${FOCUS}`}>
                  <Info className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden="true" />
                </button>
              )}
            </div>
            <div id={`tiroir-${g.id}`} role="region" aria-label={titre} hidden={!on} className={on ? 'pb-2.5 pl-8' : undefined}>
              {on && g.outils.map((x) => <Ligne key={x.id} outil={x} langue={langue} explique={explique} onDeconnexion={onDeconnexion} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Ligne({ outil, langue, explique, onDeconnexion }: { outil: Outil; langue: string; explique: boolean; onDeconnexion: () => void }) {
  const classe = `flex min-h-[46px] w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[15px] font-medium hover:bg-white/5 ${FOCUS}`;
  const contenu = (
    <>
      <span className="min-w-0 flex-1">
        {dansLaLangue(outil.label, langue)}
        {explique && <span className="mt-0.5 block text-[13px] font-normal text-white/60">{dansLaLangue(outil.aide, langue)}</span>}
      </span>
      <ChevronRight className="h-[15px] w-[15px] shrink-0 text-white/60" strokeWidth={1.7} aria-hidden="true" />
    </>
  );
  const testid = `outil-${outil.id}`;
  if (outil.action === 'deconnexion') return <button type="button" data-testid={testid} onClick={onDeconnexion} className={classe}>{contenu}</button>;
  // `dehors` : on quitte Rencontre. Un `Link` chercherait la page sous /rencontre.
  if (outil.dehors) return <a href={outil.href} data-testid={testid} className={classe}>{contenu}</a>;
  return <Link href={outil.href || '/'} data-testid={testid} className={classe}>{contenu}</Link>;
}
