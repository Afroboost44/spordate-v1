'use client';

/**
 * 326 (GO du coach, 24/12) — « Activités » ouvertes DEPUIS L'ESPACE MEMBRE : UNIQUEMENT les cours Afroboost du
 * coach du membre. Aucun lien vers les activités partenaires (décision Q3).
 *
 * La liste vient de POST /api/duo259/cours (déjà en ligne, lot 259) : le serveur tire le coach de la session
 * d'espace signée ; le navigateur n'envoie aucun coach. Aucun prix n'est calculé ici, aucun paiement n'est ouvert.
 *   - « Réserver »           -> l'espace du membre (/espace/<code>) : il réserve avec son abonnement ou ses séances.
 *   - « Réserver pour deux » -> /reserver?cours=<id> (lot 259, son paiement existant).
 * 335 (maquette 336 validée par le coach, 25/12) — chaque cours prend la CARTE D'OFFRE d'afroboost.com : zone média
 * de 220 px (photo, ou vidéo muette en boucle, de l'offre liée ; sans média : la photo par défaut de Lucas Vuitel),
 * nom, lieu, prochaine séance, « Réserver » + « Réserver pour deux ». Toujours aucun prix affiché ni calculé ici.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import { Catalogue259, Erreur259, chargerCatalogue, lienGps, lireSessionEspace } from '@/lib/duo259/espace';
import { ACTIONS_POINTS } from '@/lib/design218/navigation';
import { urlEspaceMembre } from '@/lib/duo259/entree326';
import { MenuPoints } from '@/components/design218/MenuPoints';
import { adresseSure, mediaCours335, CREDIT_DEFAUT_335, ORIGINE_MEDIAS_366, type Media335 } from '@/lib/duo259/media335';
import { rythme339 } from '@/lib/duo259/horaire339';

type Etat = 'chargement' | 'liste' | 'vide' | 'session' | 'ferme' | 'erreur';

function IconeFleche() {
  return (
    <svg className="d326-fleche" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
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

function IconeLieu() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
    </svg>
  );
}
function IconePhoto() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" />
    </svg>
  );
}

/** 335 — « réduire les animations » : la vidéo ne démarre pas toute seule (l'image d'aperçu reste). */
function useAnimationsReduites() {
  const [r, setR] = useState(false);
  useEffect(() => {
    try { setR(window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { /* ancien navigateur */ }
  }, []);
  return r;
}

/**
 * 335 — la zone média de 220 px de la carte d'offre du site.
 * 366 — jamais d'image cassée : si l'image (ou la vidéo) de l'offre ne se charge pas, la carte prend la photo par
 * défaut de son rang (Lucas Vuitel, crédit affiché), la même que pour une offre sans média. Une vidéo montre son
 * aperçu (ou cette photo) pendant le chargement : jamais de cadre noir ni gris.
 */
function MediaOffre335({ m, reduit }: { m: Media335 & { repli: string }; reduit: boolean }) {
  const [echec, setEchec] = useState<string | null>(null);
  // 366 (revue) : un aperçu de vidéo en erreur ne déclenche aucun onError sur <video> -> on le précharge ; s'il échoue,
  // l'aperçu devient la photo par défaut du rang (jamais de cadre sombre pendant le chargement de la vidéo).
  const posterVoulu = m.type === 'video' ? m.poster : null;
  const [posterKo, setPosterKo] = useState<string | null>(null);
  useEffect(() => {
    if (!posterVoulu || posterVoulu === m.repli) return;
    let vivant = true;
    const img = new Image();
    img.onerror = () => { if (vivant) setPosterKo((prev) => (prev === posterVoulu ? prev : posterVoulu)); };
    img.src = posterVoulu;
    return () => { vivant = false; img.onerror = null; };
  }, [posterVoulu, m.repli]);
  const tombe = echec === m.src && m.type !== 'defaut';
  const vue: Media335 = tombe ? { type: 'defaut', src: m.repli, credit: CREDIT_DEFAUT_335 }
    : m.type === 'video' && posterKo !== null && posterKo === m.poster ? { ...m, poster: m.repli } : m;
  return (
    <div className="d335-media" data-testid="r335-media" data-media={vue.type} data-repli={tombe ? '1' : undefined}>
      {vue.type === 'video' ? (
        <video key={vue.src} src={vue.src} poster={vue.poster || m.repli} autoPlay={!reduit} muted loop playsInline preload="metadata"
          aria-hidden="true" tabIndex={-1} onError={() => setEchec(m.src)} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={vue.src} src={vue.src} alt="" loading="lazy" decoding="async" draggable={false}
          onError={vue.type === 'defaut' ? undefined : () => setEchec(m.src)} />
      )}
      {vue.type === 'image' && <span className="d335-ico-photo" aria-hidden="true"><IconePhoto /></span>}
      {vue.type === 'defaut' && <span className="d335-credit" data-testid="r335-credit">{vue.credit}</span>}
    </div>
  );
}

export default function ActivitesCoach326() {
  const { t } = useLanguage();
  const [etat, setEtat] = useState<Etat>('chargement');
  const [catalogue, setCatalogue] = useState<Catalogue259 | null>(null);
  const [essai, setEssai] = useState(0);
  const espace = urlEspaceMembre(lireSessionEspace()?.code);
  const reduit = useAnimationsReduites();
  const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
  // 366 — les médias des offres viennent d'afroboost.com (jamais du domaine ou de l'application de SporDate).
  const origineMedias = process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN || ORIGINE_MEDIAS_366;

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
  // 339 — le coach change une offre dans son tableau de bord : la carte suit dès que le membre revient sur la page
  // (onglet ou application de nouveau visible). Relecture silencieuse ; l'état ne change que si la réponse change.
  useEffect(() => {
    let vivant = true;
    const relire = () => {
      if (document.visibilityState !== 'visible') return;
      chargerCatalogue().then((c) => {
        if (!vivant) return;
        setCatalogue((prev) => (prev && JSON.stringify(prev) === JSON.stringify(c) ? prev : c));
        setEtat((prev) => (prev === 'liste' || prev === 'vide' ? (c.cours.length ? 'liste' : 'vide') : prev));
      }).catch(() => { /* la relecture silencieuse n'affiche jamais d'erreur : l'écran garde son état */ });
    };
    document.addEventListener('visibilitychange', relire);
    window.addEventListener('focus', relire);
    return () => { vivant = false; document.removeEventListener('visibilitychange', relire); window.removeEventListener('focus', relire); };
  }, []);

  return (
    <div className="d218 w-full min-h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h))]">
    <div className="d218-r259 d326 mx-auto w-full max-w-[760px] px-5 pt-7 pb-8" data-testid="r326-activites-coach">
      {/* Les mêmes « ⋯ » que la page Activités (préférences, inviter, aide) : rien n'est retiré. */}
      <MenuPoints actions={ACTIONS_POINTS.activites} />
      <div className="mb-6">
        <h1 className="d218-titre">Activités</h1>
        <p className="d218-sous mt-2">{t('r326_sous_titre')}</p>
      </div>

      {etat === 'chargement' && (
        // 329 (coach, 24/12) : JAMAIS de rectangle gris. Le texte d'attente existant de « Réserver » (r259), rien de nouveau.
        <p className="text-sm text-[color:var(--sv-gris)]" role="status" data-testid="r326-chargement">{t('r259_chargement')}</p>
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
          <ul className="d335-grille m-0 p-0 list-none" data-testid="r326-liste">
            {catalogue.cours.map((c, i) => {
              const premiere = c.dates[0];
              const rythme = rythme339(c.dates);
              const autres = Math.max(0, c.dates.length - 1);
              const lieu = [c.lieu.nom, c.lieu.ville].filter(Boolean).join(' · ') || c.lieu.adresse;
              const carte = adresseSure(lienGps(c.lieu.gps));   // https seulement (Google ou Apple Plans selon l'appareil)
              return (
                <li key={c.course_id} className="d335-offre d273-arrivee"
                  style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }} data-testid="r326-cours">
                  <MediaOffre335 m={mediaCours335(c, base, i, origineMedias)} reduit={reduit} />
                  <div className="d335-corps">
                    <h2 className="d335-nom">{c.nom}</h2>
                    {/* 339 — deux cours du même nom se distinguent d'un coup d'œil : leur rythme (vraies dates) sous le titre. */}
                    {(rythme || c.duree) ? (
                      <div className="d218-petit" data-testid="r339-rythme">
                        {[rythme ? (rythme.type === 'hebdo' ? `${t(`r339_chaque_${rythme.jour}`)} · ${rythme.heure}` : rythme.libelle) : '', c.duree].filter(Boolean).join(' · ')}
                      </div>
                    ) : null}
                    {lieu && (carte ? (
                      <a href={carte} target="_blank" rel="noopener noreferrer" className="d335-lieu no-underline" data-testid="r335-lieu">
                        <IconeLieu /><span>{lieu}</span>
                      </a>
                    ) : (
                      <p className="d335-lieu" data-testid="r335-lieu"><IconeLieu /><span>{lieu}</span></p>
                    ))}
                    {premiere && (
                      <p className="d335-seance">
                        <IconeCalendrier />
                        <span>{t('r326_prochaine')} : {premiere.libelle}
                          {autres > 0 && <span className="text-[color:var(--sv-gris)]"> ({autres === 1 ? t('r326_une_autre_date') : t('r326_autres_dates', { n: autres })})</span>}
                        </span>
                      </p>
                    )}
                    <div className="d335-btns">
                      <a href={espace} className="d335-reserver d326-action no-underline" data-testid="r326-reserver">
                        {t('r326_reserver')}
                      </a>
                      <Link href={`/reserver?cours=${encodeURIComponent(c.course_id)}&pour=deux`} className="d335-deux d326-action no-underline"
                        data-testid="r326-pour-deux">
                        {t('r326_pour_deux')}
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="d218-petit mt-6 text-center">{t('r326_aide_reserver')}</p>
        </>
      )}
    </div>
    </div>
  );
}
