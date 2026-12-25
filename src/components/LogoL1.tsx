/**
 * 338 — Le logo L1 de SporDate en SVG (currentColor). `contour` : la version « vide » de la barre du bas.
 * Logo de secours de SpordateurLogo (rien d'importé dans « Logos du site ») et icône de SporDate dans la barre.
 */
import { LAME_L1, DEMI_TOUR_L1, OPACITE_LAME_BAS_L1, TRAIT_CONTOUR_L1 } from '@/lib/brand/logoL1';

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

export default LogoL1;
