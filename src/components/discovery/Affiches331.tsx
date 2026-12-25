'use client';

/**
 * 331 — AFFICHES SPORDATE DANS DÉCOUVERTE (maquette ~/afroboost-qa/331/maquette.html, validée par le coach le 25/12).
 *
 * En attendant que les membres s'inscrivent : 3 affiches au FORMAT EXACT de la carte de profil (même place, même taille,
 * même glissé), après les vrais profils, ou seules quand il n'y a personne.
 *  - Jamais l'air d'un profil : marque SporDate et « n / 3 », aucun prénom, âge, ville ni % ; pas de boutons Passer / J’aime.
 *  - Un seul bouton par affiche. Sous l'affiche, l'aide du geste remplace « Réserver un cours / Où pratiquer ? ».
 *  - Aucune promesse : « Ton premier cours est offert » n'est PAS écrit (l'essai n'est pas offert à tout visiteur).
 *  - 336 : une photo par affiche, de Lucas Vuitel (crédit affiché), recadrée sans enfant, violet « Léger 1 » (choix du coach).
 *  - Charte d218 seulement (jetons --sv-*), icônes SVG, animation unique à l'arrivée (coupée si « réduire les animations »).
 * Les affiches vues sont retenues pour l'onglet (sessionStorage) : elles ne reviennent pas à chaque fin de pile.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icone218 } from '@/components/design218/Icone218';
import { useGlisserCarte273 } from '@/lib/discovery/useGlisserCarte273';
import { styleCarte } from '@/lib/discovery/glisser273';
import { AFFICHES_331, CLE_AFFICHES_331, CREDIT_AFFICHES_331, cheminAffiche331, photoAffiche331, type Affiche331 } from '@/lib/discovery/affiches331';

/** Les affiches ont-elles déjà été vues dans cet onglet ? (lu après le montage, jamais au rendu serveur) */
export function useAffiches331() {
  const [finies, setFinies] = useState(false);
  useEffect(() => {
    try { if (window.sessionStorage.getItem(CLE_AFFICHES_331) === '1') setFinies(true); } catch { /* stockage bloqué */ }
  }, []);
  const finir = useCallback(() => {
    try { window.sessionStorage.setItem(CLE_AFFICHES_331, '1'); } catch { /* stockage bloqué */ }
    setFinies(true);
  }, []);
  return { finies, finir };
}

const ICONE_MESSAGE: Record<Affiche331['id'], ReactNode> = {
  danse: <path className="d331-coeur" d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />,
  deux: <><circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><g className="d331-deux-b"><circle cx="16.5" cy="9" r="2.5" /><path d="M15.5 14.2A4.6 4.6 0 0 1 21 19" /></g></>,
  cours: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /><path className="d331-coche" d="M9 15l2 2 4-4" /></>,
};

type T = (k: string) => string;

function Affiche({ a, t, rang, dessus, onAction }: { a: Affiche331; t: T; rang: number; dessus: boolean; onAction?: () => void }) {
  const photo = photoAffiche331(a.id, process.env.NEXT_PUBLIC_BASE_PATH || '');
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.src} alt="" draggable={false} decoding="async"
        className="d331-photo absolute inset-0 w-full h-full object-cover" style={{ objectPosition: a.cadrage }} />
      <div className="d331-teinte absolute inset-0" aria-hidden="true" />
      <div className="d331-voile absolute inset-0" aria-hidden="true" />
      <div className="absolute inset-[10px] rounded-[14px] border border-[color:var(--sv-filet-fort)] pointer-events-none" aria-hidden="true" />
      <div className="absolute top-[26px] left-[26px] right-[26px] flex items-center justify-between">
        <span className="inline-flex items-center gap-2 font-[family-name:var(--sv-serif)] text-[19px] tracking-[-0.01em] text-[color:var(--sv-papier)]">
          <span className="text-[color:var(--sv-violet)]"><Icone218 nom="coeur" taille={18} trait={1.6} /></span>SporDate
        </span>
        <span className="text-xs tabular-nums text-[color:var(--sv-papier)] opacity-80" data-testid="r331-rang">{rang + 1} / {AFFICHES_331.length}</span>
      </div>
      {photo.credit && (
        <span className="absolute top-[52px] right-[22px] text-[10px] tracking-[0.02em] text-[color:var(--sv-papier)] opacity-60" data-testid="r331-credit">
          {CREDIT_AFFICHES_331}
        </span>
      )}
      <div className={`d331-texte absolute left-[26px] right-[26px] bottom-[26px] ${dessus ? 'd331-arrivee' : ''}`}>
        <span className="w-[52px] h-[52px] rounded-full border border-[color:var(--sv-filet-fort)] bg-[rgb(10_10_11/0.35)] flex items-center justify-center text-[color:var(--sv-papier)] mb-[18px]">
          <svg viewBox="0 0 24 24" width={a.id === 'deux' ? 26 : 24} height={a.id === 'deux' ? 26 : 24} aria-hidden="true" focusable="false"
            fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">{ICONE_MESSAGE[a.id]}</svg>
        </span>
        <h2 className="m-0 font-[family-name:var(--sv-serif)] font-normal text-[38px] leading-[1.04] tracking-[-0.015em] text-[color:var(--sv-papier)] [text-wrap:balance]">
          {t(`r331_${a.cle}_titre`)} <em className="italic text-[color:var(--sv-violet)]">{t(`r331_${a.cle}_em`)}</em>
        </h2>
        <p className="mt-3 mb-[22px] text-[15px] leading-normal text-[color:var(--sv-papier)] opacity-[0.86] max-w-[30ch]">{t(`r331_${a.cle}_texte`)}</p>
        <button type="button" onClick={onAction} tabIndex={dessus ? 0 : -1} data-testid={`r331-action-${a.id}`}
          className="d331-action w-full h-[52px] rounded-full bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)] text-[15px] font-semibold inline-flex items-center justify-center gap-2">
          <Icone218 nom={a.icone} taille={18} /><span>{t(`r331_${a.cle}_bouton`)}</span>
          <span className="d331-fleche"><Icone218 nom="fleche" taille={18} /></span>
        </button>
      </div>
    </>
  );
}

export default function Affiches331({ t, seules, espaceMembre, onFini }: { t: T; seules: boolean; espaceMembre: boolean; onFini: () => void }) {
  const router = useRouter();
  const [i, setI] = useState(0);
  const suivante = useCallback(() => { const s = i + 1; setI(s); if (s >= AFFICHES_331.length) onFini(); }, [i, onFini]);
  const glisse = useGlisserCarte273({ bloque: i >= AFFICHES_331.length, cle: `331-${i}`, onLike: suivante, onPass: suivante });
  const style = styleCarte(glisse.dx, glisse.phase, glisse.reduit);
  const a = AFFICHES_331[i];
  if (!a) return null;
  const apres = AFFICHES_331[i + 1];
  const k = Math.min(1, Math.abs(Number(glisse.dx) || 0) / 160);
  const aide = seules && i === 0 ? t('r331_aucun') : t('r331_glisse');
  return (
    <div className="mx-auto w-full max-w-[760px] px-[18px] pt-1.5 pb-3 flex flex-col h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h)-2.75rem)] min-h-[440px]"
      data-testid="r331-affiches" data-seules={seules ? '1' : '0'}>
      <div className="flex-1 min-h-0 flex justify-center">
        <div className="relative h-full w-full md:w-auto md:aspect-[3/4] max-w-full">
          {apres && (
            <article aria-hidden="true" className="d331-carte absolute inset-0 rounded-[20px] overflow-hidden bg-[color:var(--sv-carte-2)]"
              style={{ transform: `scale(${(0.965 + 0.035 * k).toFixed(3)}) translateY(${(10 - 10 * k).toFixed(1)}px)`, filter: `brightness(${(0.7 + 0.3 * k).toFixed(3)})` }}>
              <Affiche a={apres} t={t} rang={i + 1} dessus={false} />
            </article>
          )}
          <article key={a.id} tabIndex={0} data-testid="r331-carte" data-affiche={a.id} data-glisse={glisse.phase}
            aria-label={t('r331_aria').replace('{n}', String(i + 1)).replace('{total}', String(AFFICHES_331.length))}
            onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === 'ArrowLeft') void glisse.partir('pass'); if (e.key === 'ArrowRight') void glisse.partir('like'); }}
            className="d331-carte absolute inset-0 rounded-[20px] overflow-hidden bg-[color:var(--sv-carte-2)] select-none cursor-grab active:cursor-grabbing"
            style={{ transform: style.transform, transition: style.transition, touchAction: 'pan-y', willChange: glisse.phase === 'repos' ? undefined : 'transform' }}
            {...glisse.gestes}>
            <Affiche a={a} t={t} rang={i} dessus onAction={() => router.push(cheminAffiche331(a.cible, espaceMembre))} />
          </article>
        </div>
      </div>
      <div className="mt-3 h-[50px] flex items-center justify-center gap-3.5 text-[13px] text-[color:var(--sv-gris)]" data-testid="r331-aide">
        <span className="inline-flex gap-1.5" aria-hidden="true">
          {AFFICHES_331.map((x, n) => <i key={x.id} className={`d331-point ${n === i ? 'd331-point-on' : ''}`} />)}
        </span>
        <span className="inline-flex items-center gap-1.5"><span className="d331-invite"><Icone218 nom="retour" taille={16} /></span>{aide}</span>
      </div>
    </div>
  );
}
