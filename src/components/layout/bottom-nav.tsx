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
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { useAuth } from '@/context/AuthContext';
import { ongletsBarre } from '@/lib/design218/navigation';
import { Icone218 } from '@/components/design218/Icone218';
import { useLanguage } from '@/context/LanguageContext';

export default function BottomNav() {
  const { isLoggedIn } = useAuth();
  const { t } = useLanguage();
  const chemin = usePathname() || '';
  const onglets = ongletsBarre({
    integre: EN_MODE_INTEGRE,
    origine: process.env.NEXT_PUBLIC_AFROBOOST_ORIGIN,
    connecte: isLoggedIn,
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
              <Icone218 nom={o.icone} taille={24} trait={1.8} />
              <span className="truncate max-w-full">{t(o.cle)}</span>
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
