'use client';

/**
 * 273 lot 4 — Pastilles d'intention de la maquette R8 (validée par le coach le 23/12 à 07:56) :
 * Tout / Partenaire de danse / Partenaire de sport / Entre amis / En couple / Amour.
 * Elles filtrent VRAIMENT : un profil n'apparaît sous une pastille que s'il l'a déclarée
 * (users/{uid}.intentions, réglé dans /preferences). Une ligne, défilement horizontal sur
 * téléphone ; « s'allument au toucher » (d273-pastille, coupé par « réduire les animations »).
 * Couleurs : jetons --sv-* uniquement.
 */

import { INTENTIONS_273, type Pastille273 } from '@/lib/discovery/preferences273';

export const PASTILLES_273: Pastille273[] = ['tout', ...INTENTIONS_273];

export default function Pastilles273({ t, valeur, onChange }: { t: (cle: string) => string; valeur: Pastille273; onChange: (p: Pastille273) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label={t('d273_pastilles_label')}
      data-testid="discovery-pastilles"
      className="mx-auto w-full max-w-[760px] h-11 px-[18px] flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {PASTILLES_273.map((p) => {
        const actif = p === valeur;
        return (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={actif}
            data-testid={`discovery-pastille-${p}`}
            onClick={() => { if (!actif) onChange(p); }}
            className={`d273-pastille shrink-0 h-8 rounded-2xl px-3 inline-flex items-center text-[13px] whitespace-nowrap ${
              actif
                ? 'bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)] font-semibold'
                : 'border border-[color:var(--sv-trait)] text-[color:var(--sv-papier)]'
            }`}
          >
            {t(`d273_pastille_${p}`)}
          </button>
        );
      })}
    </div>
  );
}
