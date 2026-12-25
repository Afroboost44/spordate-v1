"use client";

/**
 * 218 — LA BARRE DU BAS COMMUNE (décision du coach, 21/12 10:01), collée en bas de l'écran.
 * 257 — maquettes validées le 22/12 : QUATRE onglets centrés (Accueil, Chat, Live, Rencontre),
 * la même barre que l'espace membre du site, sur téléphone comme sur ordinateur.
 *
 * Collée en bas : `position: fixed` + zone sûre (iPhone) + un espaceur de même hauteur posé
 * avant elle, pour que la fin du contenu ne passe jamais dessous. Sur ordinateur : pastille
 * centrée (maquettes 218).
 *
 * RIEN N'EST RETIRÉ. Ce que l'ancienne barre portait reste atteignable depuis l'en-tête :
 *   - Messages        -> icône de chat de l'en-tête (/chat) ;
 *   - Activités       -> onglet « Rencontre » (connecté) et menu de l'en-tête ;
 *   - Rencontres, Profil, Premium, Notifications -> menu de l'en-tête (MenuIntegre) ;
 *   - Plus (tiroirs 184, si allumés) -> icône de menu de l'en-tête, téléphone compris.
 * Les quatre premiers onglets ouvrent des pages d'afroboost.com qui existent déjà : lien
 * ordinaire (<a>), jamais le routeur Next, qui chercherait la page dans Rencontre.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { useAuth } from '@/context/AuthContext';
import { ongletsBarre, codeEspaceDepuis, CLE_ESPACE_SITE } from '@/lib/design218/navigation';
import type { ReactElement } from 'react';
import { LogoSporDate } from '@/components/LogoL1';

// 260 — les MÊMES icônes que la barre de l'espace du site (SvgIcon d'Afroboost : home, messageCircle,
// headphones ; trait 2, 22 px) ; SporDate = le logo L1 (338), pour qu'on ne voie aucune différence en passant de l'un à l'autre.
const ICONES_SITE: Record<string, ReactElement> = {
  accueil: <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></>,
  chat: <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />,
  live: <><path d="M3 18v-6a9 9 0 0 1 18 0v6" /><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z" /><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" /></>,
};
import { useLanguage } from '@/context/LanguageContext';

export default function BottomNav() {
  const { isLoggedIn } = useAuth();
  const { t } = useLanguage();
  const chemin = usePathname() || '';
  // 262 — le code de l'espace du membre (chaîne : aucune boucle), lu une fois au montage.
  const [codeEspace, setCodeEspace] = useState<string | null>(null);
  useEffect(() => {
    if (!EN_MODE_INTEGRE) return;
    try { setCodeEspace(codeEspaceDepuis(window.localStorage.getItem(CLE_ESPACE_SITE))); } catch { /* stockage bloqué */ }
  }, []);
  const onglets = ongletsBarre({
    integre: EN_MODE_INTEGRE,
    origine: process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN,
    connecte: isLoggedIn,
    codeEspace,
  });

  return (
    <>
      <div className="d218-barre-espace" aria-hidden="true" />
      <nav className="d218-barre" aria-label={t('d218_barre_aria')} data-testid="barre-218">
        {onglets.map((o) => {
          // 252 — l'onglet actif suit la page : Chat sur les conversations de Rencontre, Rencontre ailleurs.
          const surChat = chemin === '/chat' || chemin.startsWith('/chat/');
          const courant = o.id === (surChat ? 'chat' : 'rencontre');
          const contenu = (
            <>
              {o.id === 'rencontre'
                // 338 — SporDate = le logo du réglage « Logos du site », sinon L1 (vide au repos, plein dans SporDate), comme dans l'espace.
                ? <LogoSporDate taille={22} contour={!courant} />
                : <svg viewBox="0 0 24 24" width={22} height={22} aria-hidden="true" focusable="false" fill="none"
                    stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{ICONES_SITE[o.id]}</svg>}
              <span className="d218-barre-libelle">{t(o.cle)}</span>
            </>
          );
          return o.dehors ? (
            <a
              key={o.id} href={o.href} data-testid={`onglet-${o.id}`}>
              {contenu}
            </a>
          ) : (
            <Link key={o.id} href={o.href} aria-current={courant ? 'page' : undefined} data-testid={`onglet-${o.id}`}>
              {contenu}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
