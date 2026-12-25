/**
 * Logo Spordateur — affiche l'image uploadée par l'admin si configurée,
 * sinon fallback sur le SVG inline "S" stylisé historique.
 *
 * Fix #131 — Lit settings/site.brand via useBrandLogos() hook (onSnapshot
 * realtime). Quand l'admin uploade un nouveau logo via /admin/manage page
 * Site, TOUTES les instances de SpordateurLogo (header, footer, modals,
 * PWARegister, signup, login, partner pages…) se mettent à jour en direct
 * sans refresh.
 *
 * Fallback SVG : preserve l'aspect "currentColor → text-accent" du composant
 * historique. Utilise le path "S" courbe + 2 cercles, design original.
 *
 * @module
 */

'use client';

import { useBrandLogos, getBestLogoUrl } from '@/lib/brand/useBrandLogos';
import { LogoL1 } from '@/components/LogoL1';

interface SpordateurLogoProps {
  /** Tailwind classes (size + couleur override via text-X). Défaut text-accent. */
  className?: string;
  /** Label aria pour a11y. */
  ariaLabel?: string;
  /** Fix #190 — Si true : rend le logo SANS le wrapper cercle noir (cas
   *  où le logo est déjà sur un fond coloré, ex: bouton Like rose). Le PNG
   *  uploadé est rendu en object-contain à 100% sur le className parent. */
  bare?: boolean;
}

export function SpordateurLogo({
  className = 'h-7 w-7 text-accent',
  ariaLabel = 'Spordateur',
  bare = false,
}: SpordateurLogoProps) {
  const brand = useBrandLogos();
  const imageUrl = getBestLogoUrl(brand);

  // Fix #131 + #135 — Si l'admin a uploadé un logo, on l'affiche dans un
  // ROND NOIR (rounded-full bg-black) avec le PNG transparent du logo au
  // centre. Charte Spordateur cohérente : icône partout sur fond noir circulaire.
  // Le className parent (h-7 w-7, h-10 w-10, h-24 w-24...) sert à dimensionner
  // le wrapper. L'image est en object-contain à 75% pour laisser une marge
  // visuelle propre (le logo ne touche pas les bords du cercle).
  //
  // Fix #190 — Mode bare : pas de wrapper cercle noir (le logo s'affiche sur
  // le fond du parent qui peut déjà être coloré, ex: bouton Like rose).
  if (imageUrl) {
    if (bare) {
      // Fix #192 — mix-blend-mode: screen rend le fond noir du PNG transparent
      // sur la couleur du parent (rose accent, etc.). Seul le blanc du logo
      // reste visible → effet "logo blanc directement posé sur cercle coloré".
      // Robuste si le PNG uploadé a un background noir OU transparent.
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          className={className}
          style={{ objectFit: 'contain', mixBlendMode: 'screen' }}
          role="img"
          aria-label={ariaLabel}
        />
      );
    }
    return (
      <span
        className={`${className} inline-flex items-center justify-center bg-black rounded-full overflow-hidden`}
        role="img"
        aria-label={ariaLabel}
      >
        <img
          src={imageUrl}
          alt=""
          className="w-[75%] h-[75%] object-contain"
        />
      </span>
    );
  }

  // 338 — Logo de secours (rien d'importé dans « Logos du site ») : L1, le S en deux lames (suit currentColor).
  return <LogoL1 className={className} ariaLabel={ariaLabel} />;
}
