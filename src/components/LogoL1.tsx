/**
 * 338 — Le logo L1 de SporDate en SVG (currentColor). `contour` : la version « vide » de la barre du bas.
 * Logo de secours de SpordateurLogo (rien d'importé dans « Logos du site ») et icône de SporDate dans la barre.
 */
'use client';

import { useId } from 'react';
import { LAME_L1, DEMI_TOUR_L1, OPACITE_LAME_BAS_L1, TRAIT_CONTOUR_L1 } from '@/lib/brand/logoL1';
import { useBrandLogos } from '@/lib/brand/useBrandLogos';
import { adresseLogoPublique } from '@/lib/brand/logoPublic';

interface LogoL1Props {
  className?: string;
  contour?: boolean;
  taille?: number;
  ariaLabel?: string;
}

export function LogoL1({ className, contour = false, taille, ariaLabel }: LogoL1Props) {
  const trait = contour
    ? { fill: 'none', stroke: 'currentColor', strokeWidth: TRAIT_CONTOUR_L1, strokeLinejoin: 'round' as const }
    : { fill: 'currentColor' };
  return (
    <svg viewBox="0 0 48 48" width={taille} height={taille} className={className} focusable="false"
      {...(ariaLabel ? { role: 'img', 'aria-label': ariaLabel } : { 'aria-hidden': true })}
      style={{ overflow: 'visible' }} data-logo="l1">
      <path d={LAME_L1} {...trait} />
      <path d={LAME_L1} transform={DEMI_TOUR_L1} opacity={OPACITE_LAME_BAS_L1} {...trait} />
    </svg>
  );
}

/**
 * 338 — Le logo SporDate qui SUIT le réglage « Logos du site » (même règle que l'espace d'Afroboost, GET /api/marque) :
 * logo importé -> sa silhouette en masque (currentColor ; `contour` = son contour, comme L1 vide) ; sinon L1.
 * Barre du bas et Découverte vide : on ne voit aucune différence en passant de l'espace à SporDate.
 */
export function LogoSporDate({ className, contour = false, taille, ariaLabel }: LogoL1Props) {
  const brand = useBrandLogos();
  const id = `logo-sd-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const adresse = adresseLogoPublique(brand);
  if (!adresse) return <LogoL1 className={className} contour={contour} taille={taille} ariaLabel={ariaLabel} />;
  return (
    <svg viewBox="0 0 24 24" width={taille} height={taille} className={className} focusable="false"
      {...(ariaLabel ? { role: 'img', 'aria-label': ariaLabel } : { 'aria-hidden': true })} data-logo="importe">
      <defs>
        {contour ? (
          <filter id={`${id}-f`} x="-10%" y="-10%" width="120%" height="120%">
            <feMorphology in="SourceAlpha" operator="erode" radius="0.9" result="e" />
            <feComposite in="SourceAlpha" in2="e" operator="out" />
          </filter>
        ) : null}
        <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24" style={{ maskType: 'alpha' }}>
          <image href={adresse} x="0" y="0" width="24" height="24" preserveAspectRatio="xMidYMid meet"
            filter={contour ? `url(#${id}-f)` : undefined} />
        </mask>
      </defs>
      <rect x="0" y="0" width="24" height="24" fill="currentColor" mask={`url(#${id}-m)`} />
    </svg>
  );
}

export default LogoL1;
