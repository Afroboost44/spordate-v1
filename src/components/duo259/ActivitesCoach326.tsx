'use client';

/**
 * 326 (GO du coach, 24/12) — « Activités » ouvertes DEPUIS L'ESPACE MEMBRE : UNIQUEMENT les cours Afroboost du
 * coach du membre. Aucun lien vers les activités partenaires (décision Q3).
 *
 * La liste vient de POST /api/duo259/cours (déjà en ligne, lot 259) : le serveur tire le coach de la session
 * d'espace signée ; le navigateur n'envoie aucun coach. Aucun prix n'est calculé ici, aucun paiement n'est ouvert.
 *   - « Réserver »           -> l'espace du membre (/espace/<code>) : il réserve avec son abonnement ou ses séances.
 *   - « Réserver pour deux » -> /reserver?cours=<id> (lot 259, son paiement existant).
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { Catalogue259, Erreur259, chargerCatalogue, lireSessionEspace } from '@/lib/duo259/espace';
import { CarteLieu259 } from '@/components/duo259/ReserverDuo';
import { ACTIONS_POINTS, origineAfroboost } from '@/lib/design218/navigation';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { MenuPoints } from '@/components/design218/MenuPoints';

type Etat = 'chargement' | 'liste' | 'vide' | 'session' | 'ferme' | 'erreur';

/** PURE — l'adresse de l'espace du membre (code de SA session ; l'accès reste contrôlé par le site). */
export function urlEspaceMembre(code: string | null | undefined, integre: boolean = EN_MODE_INTEGRE,
  origine: string | null | undefined = process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN): string {
  const o = origineAfroboost(integre, origine);
  const c = String(code || '').trim();
  return /^[A-Za-z0-9-]{3,40}$/.test(c) ? `${o}/espace/${encodeURIComponent(c)}` : `${o}/`;
}

function IconeFleche() {
  return (
    <svg className="d326-fleche" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  );
}
function IconeDeux() {
  return (
    <svg className="d326-deux" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <circle className="d326-deux-b" cx="16.5" cy="9" r="2.5" /><path className="d326-deux-b" d="M15.5 14.2A4.6 4.6 0 0 1 21 19" />
    </svg>
  );
}
function IconeCalendrier() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

export default function ActivitesCoach326() {
  const { t } = useLanguage();
  const [etat, setEtat] = useState<Etat>('chargement');
  const [catalogue, setCatalogue] = useState<Catalogue259 | null>(null);
  const [essai, setEssai] = useState(0);
  const espace = urlEspaceMembre(lireSessionEspace()?.code);

  useEffect(() => {
    let vivant = true;
    setEtat('chargement');
    chargerCatalogue().then((c) => {
      if (!vivant) return;
      setCatalogue(c);
      setEtat(c.cours.length ? 'liste' : 'vide');
    }).catch((e) => {
      if (!vivant) return;
      // 404 : les routes « Réserver pour deux » sont fermées sur le site (réglage DUO259_OUVERT) -> l'espace du membre, rien d'autre.
      setEtat(e instanceof Erreur259 && e.statut === 403 ? 'session' : e instanceof Erreur259 && e.statut === 404 ? 'ferme' : 'erreur');
    });
    return () => { vivant = false; };
  }, [essai]);
  const reessayer = useCallback(() => setEssai((n) => n + 1), []);

  return (
    <div className="d218 d218-r259 d326 mx-auto w-full max-w-[760px] px-5 pt-7 pb-8 min-h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h))]"
      data-testid="r326-activites-coach">
      {/* Les mêmes « ⋯ » que la page Activités (préférences, inviter, aide) : rien n'est retiré. */}
      <MenuPoints actions={ACTIONS_POINTS.activites} />
      <div className="mb-6">
        <h1 className="d218-titre">Activités</h1>
        <p className="d218-sous mt-2">{t('r326_sous_titre')}</p>
      </div>

      {etat === 'chargement' && (
        <div className="flex flex-col gap-3" role="status" aria-label={t('r259_chargement')} data-testid="r326-chargement">
          {[0, 1].map((i) => <div key={i} className="d218-squelette h-[188px]" />)}
        </div>
      )}

      {(etat === 'vide' || etat === 'session' || etat === 'ferme' || etat === 'erreur') && (
        <div className="d218-carte d273-arrivee p-6 flex flex-col items-start gap-4" data-testid={`r326-${etat}`}>
          <span className="w-11 h-11 rounded-full border border-[color:var(--sv-filet-fort)] text-[color:var(--sv-violet)] flex items-center justify-center">
            <IconeCalendrier />
          </span>
          <p className="m-0 text-[15px] leading-relaxed text-[color:var(--sv-papier)]">
            {etat === 'vide' ? t('r326_vide') : etat === 'session' ? t('r326_session') : etat === 'ferme' ? t('r326_ferme') : t('r326_erreur')}
          </p>
          {etat === 'erreur' ? (
            <button type="button" onClick={reessayer} className="d218-pilule-2" data-testid="r326-reessayer">{t('r326_reessayer')}</button>
          ) : (
            <a href={espace} className="d218-pilule d326-action no-underline" data-testid="r326-espace">
              {etat === 'session' ? t('r326_rouvrir') : etat === 'ferme' ? t('r326_reserver_espace') : t('r326_retour_espace')}<IconeFleche />
            </a>
          )}
        </div>
      )}

      {etat === 'liste' && catalogue && (
        <>
          <ul className="m-0 p-0 list-none flex flex-col gap-3" data-testid="r326-liste">
            {catalogue.cours.map((c, i) => {
              const premiere = c.dates[0];
              const autres = Math.max(0, c.dates.length - 1);
              return (
                <li key={c.course_id} className="d218-carte d273-arrivee p-4 flex flex-col gap-3.5"
                  style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }} data-testid="r326-cours">
                  <div>
                    <h2 className="d218-titre-2 !text-[22px] m-0">{c.nom}</h2>
                    {c.duree ? <div className="d218-petit mt-0.5">{c.duree}</div> : null}
                  </div>
                  {premiere && (
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 text-[color:var(--sv-violet)]"><IconeCalendrier /></span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-[color:var(--sv-gris)]">{t('r326_prochaine')}</div>
                        <div className="text-sm font-semibold">{premiere.libelle}</div>
                        {autres > 0 && (
                          <div className="text-xs text-[color:var(--sv-gris)]">
                            {autres === 1 ? t('r326_une_autre_date') : t('r326_autres_dates', { n: autres })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {(c.lieu.nom || c.lieu.adresse) && <CarteLieu259 lieu={c.lieu} />}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <a href={espace} className="d218-pilule d326-action no-underline" data-testid="r326-reserver">
                      {t('r326_reserver')}<IconeFleche />
                    </a>
                    <Link href={`/reserver?cours=${encodeURIComponent(c.course_id)}`} className="d218-pilule-2 d326-action no-underline"
                      data-testid="r326-pour-deux">
                      <IconeDeux />{t('r326_pour_deux')}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="d218-petit mt-6 text-center">{t('r326_aide_reserver')}</p>
        </>
      )}
    </div>
  );
}
