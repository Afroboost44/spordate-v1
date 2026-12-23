'use client';

/**
 * 273 lot 4 (consigne 299) — choix pays + région, listes FERMÉES (ISO 3166-1 / 3166-2, noms français,
 * données embarquées : src/lib/geo). La région dépend du pays ; changer de pays efface la région.
 * Pays sans subdivision : pas de liste de régions (facultative). Sélecteurs natifs : lisibles au
 * lecteur d'écran et sur téléphone, sans bibliothèque en plus. Couleurs : jetons --sv-* (repli neutre).
 */

import { PAYS_273, regionsDe273 } from '@/lib/geo/paysRegions273';

const CHAMP =
  'w-full h-11 px-3 rounded-md bg-[color:var(--sv-carte-2,#1D1D20)] border border-[color:var(--sv-trait,#2a2a2e)] text-[color:var(--sv-papier,#F4F2EE)] text-sm';

export default function ChoixPaysRegion273({
  t, pays, region, libellePays, libelleRegion, toutLibelle, onChange, prefixeTest = 'geo',
}: {
  t: (cle: string) => string;
  pays: string;
  region: string;
  libellePays: string;
  libelleRegion: string;
  /** Libellé de l'option vide (« Tous les pays » en préférence, « Choisir » dans le profil). */
  toutLibelle: string;
  onChange: (pays: string, region: string) => void;
  prefixeTest?: string;
}) {
  const regions = regionsDe273(pays);
  return (
    <div className="flex flex-col gap-3" data-testid={`${prefixeTest}-pays-region`}>
      <label className="flex flex-col gap-2">
        <span className="text-xs uppercase tracking-wider text-white/60">{libellePays}</span>
        <select
          className={CHAMP}
          value={pays}
          data-testid={`${prefixeTest}-pays`}
          onChange={(e) => onChange(e.target.value, '')}
        >
          <option value="">{toutLibelle}</option>
          {PAYS_273.map(([code, nom]) => (
            <option key={code} value={code}>{nom}</option>
          ))}
        </select>
      </label>
      {pays && regions.length > 0 && (
        <label className="flex flex-col gap-2">
          <span className="text-xs uppercase tracking-wider text-white/60">{libelleRegion}</span>
          <select
            className={CHAMP}
            value={region}
            data-testid={`${prefixeTest}-region`}
            onChange={(e) => onChange(pays, e.target.value)}
          >
            <option value="">{t('d273_region_toutes')}</option>
            {regions.map(([code, nom]) => (
              <option key={code} value={code}>{nom}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
