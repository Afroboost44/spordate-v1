'use client';

/**
 * 259 — « Où pratiquer ? » dans l'espace membre (maquette R6) : les lieux des cours de SON coach,
 * avec l'adresse en clair, « Itinéraire GPS » (Plans sur iPhone, Google Maps ailleurs) et « Réserver »
 * (qui ouvre la réservation sur les cours de ce lieu). Données existantes, lues par le serveur.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { Catalogue259, chargerCatalogue, enEspaceMembre } from '@/lib/duo259/espace';
import { BoutonGps259, IconeLieu259 } from './ReserverDuo';

export default function LieuxCoach() {
  const { t } = useLanguage();
  const [etat, setEtat] = useState<'chargement' | 'hors_espace' | 'pret' | 'erreur'>('chargement');
  const [lieux, setLieux] = useState<Catalogue259['lieux']>([]);

  useEffect(() => {
    if (!enEspaceMembre()) { setEtat('hors_espace'); return; }
    let vivant = true;
    chargerCatalogue()
      .then((c) => { if (vivant) { setLieux(c.lieux); setEtat('pret'); } })
      .catch(() => { if (vivant) setEtat('erreur'); });
    return () => { vivant = false; };
  }, []);

  const cadre = 'd218 mx-auto w-full max-w-[760px] px-[18px] pt-1.5 pb-4 flex flex-col gap-3';
  if (etat === 'chargement') return <div className={cadre}><p role="status" className="text-sm text-[color:var(--sv-gris)]">{t('r259_chargement')}</p></div>;
  if (etat !== 'pret') {
    return (
      <div className={cadre} data-testid={`r259-lieux-${etat}`}>
        <p className="text-sm">{etat === 'hors_espace' ? t('r259_ouvre_espace') : t('r259_erreur')}</p>
        <Link href="/discovery" className="text-sm underline text-[color:var(--sv-papier)]">{t('r259_retour')}</Link>
      </div>
    );
  }
  return (
    <div className={cadre} data-testid="r259-lieux">
      <p className="m-0 text-[13px] text-[color:var(--sv-gris)]">{t('r259_lieux_intro')}</p>
      {lieux.length === 0 && <p className="text-sm" data-testid="r259-lieux-vide">{t('r259_aucun_cours')}</p>}
      {lieux.map((l) => (
        <div key={`${l.nom}|${l.adresse}`} data-testid="r259-lieu"
          className="bg-[color:var(--sv-carte)] border border-[color:var(--sv-carte-2)] rounded-2xl p-4 flex flex-col gap-2.5">
          <div className="flex gap-2.5">
            <span className="text-[color:var(--sv-violet)]"><IconeLieu259 /></span>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold">{l.nom}</div>
              {(l.adresse || l.ville) && (
                <div className="text-[13px] mt-0.5">{[l.adresse, l.ville].filter(Boolean).join(', ')}</div>
              )}
              {l.horaires && <div className="text-xs mt-1 text-[color:var(--sv-gris)]">{l.horaires}</div>}
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <BoutonGps259 gps={l.gps} testid="r259-lieu-gps" />
            <Link href={`/reserver?cours=${encodeURIComponent(l.course_ids.join(','))}`} data-testid="r259-lieu-reserver"
              className="inline-flex items-center h-9 px-3.5 rounded-full bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)] text-[13px] font-semibold no-underline">
              {t('r259_reserver')}
            </Link>
          </div>
        </div>
      ))}
      {lieux.some((l) => l.gps) && <p className="m-0 text-[11px] text-[color:var(--sv-gris)]">{t('r259_gps_aide')}</p>}
    </div>
  );
}
