'use client';

/**
 * 273 lot 4 (consigne 299) — « Mon pays et ma région » dans /profile : la SEULE entrée où le membre
 * les donne. S'ils manquent, un court texte explique à quoi ils servent (le tri de SporDate) ; le profil
 * reste visible sans eux. Enregistrement direct de countryCode / regionCode (champs du propriétaire,
 * non protégés : aucune règle à publier). setState comparé : un profil identique ne relance rien.
 */

import { useEffect, useState } from 'react';
import ChoixPaysRegion273 from '@/components/geo/ChoixPaysRegion273';
import { estPays273, estRegionDe273 } from '@/lib/geo/paysRegions273';
import { updateUser } from '@/services/firestore';

export default function PaysRegionProfil273({
  t, uid, paysProfil, regionProfil,
}: { t: (cle: string) => string; uid: string; paysProfil?: string; regionProfil?: string }) {
  const p0 = estPays273(paysProfil) ? paysProfil : '';
  const r0 = estRegionDe273(p0, regionProfil) ? (regionProfil as string) : '';
  const [pays, setPays] = useState(p0);
  const [region, setRegion] = useState(r0);
  const [etat, setEtat] = useState<'repos' | 'envoi' | 'ok' | 'erreur'>('repos');
  useEffect(() => { setPays((prev) => (prev === p0 ? prev : p0)); setRegion((prev) => (prev === r0 ? prev : r0)); }, [p0, r0]);

  const modifie = pays !== p0 || region !== r0;
  const enregistrer = async () => {
    setEtat('envoi');
    try {
      await updateUser(uid, { countryCode: pays, regionCode: region });
      setEtat('ok');
    } catch {
      setEtat('erreur');
    }
  };

  return (
    <div className="space-y-2" data-testid="profil-pays-region">
      {!p0 && <p className="text-xs text-[color:var(--sv-gris,#A19E98)]" data-testid="profil-pays-manquant">{t('d273_profil_pays_manquant')}</p>}
      <ChoixPaysRegion273
        t={t}
        pays={pays}
        region={region}
        libellePays={t('d273_pays_mien')}
        libelleRegion={t('d273_region_mienne')}
        toutLibelle={t('d273_pays_choisir')}
        prefixeTest="profil"
        onChange={(p, r) => { setPays(p); setRegion(r); setEtat('repos'); }}
      />
      {(modifie || etat !== 'repos') && (
        <button
          type="button"
          onClick={() => { void enregistrer(); }}
          disabled={!modifie || etat === 'envoi'}
          data-testid="profil-pays-enregistrer"
          className="d218-pilule-2 !min-h-[44px] !px-4 !text-sm disabled:opacity-50"
        >
          {etat === 'ok' && !modifie ? t('d273_pays_enregistre') : etat === 'erreur' ? t('d273_pays_erreur') : t('d273_pays_enregistrer')}
        </button>
      )}
    </div>
  );
}
