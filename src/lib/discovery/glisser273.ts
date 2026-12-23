/**
 * 273 lot 2 — Le glissé de la carte SporDate (gauche = « Je passe », droite = « J'aime »).
 *
 * L'audit 273 l'a montré : le « swipe » n'avait jamais existé sur /discovery, seuls
 * les boutons ✕ / ♥ marchaient. Ce module est PUR (aucun React, aucun Firestore) :
 * il décide, à partir du seul geste, si la carte doit partir et de quel côté. Le
 * glissé appelle ensuite EXACTEMENT les mêmes fonctions que les boutons
 * (handlePass / handleLike) : aucune deuxième façon de liker, aucun doublon.
 *
 * @module
 */

export type SensGlisse = 'like' | 'pass';

/** Distance (px) à partir de laquelle un glissé lâché fait partir la carte. */
export const SEUIL_GLISSE_PX = 96;
/** Un glissé plus court part quand même s'il est vif (px/ms)… */
export const SEUIL_VITESSE = 0.55;
/** … mais jamais en dessous de cette distance (un simple toucher n'est pas un glissé). */
export const DISTANCE_MIN_VIVE_PX = 32;
/** En dessous, le geste est un toucher : la photo garde son lien vers la fiche. */
export const DISTANCE_TOUCHER_PX = 8;
/** Durée du départ de la carte (ms). 0 quand le téléphone demande de réduire les animations. */
export const DUREE_DEPART_MS = 260;

function nombre(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * Le geste est-il horizontal ? Tant qu'il ne l'est pas, on laisse la page
 * défiler verticalement (touch-action: pan-y sur la carte).
 */
export function estGlisseHorizontal(dx: unknown, dy: unknown): boolean {
  const x = Math.abs(nombre(dx));
  const y = Math.abs(nombre(dy));
  return x > DISTANCE_TOUCHER_PX && x > y;
}

export interface GesteLache {
  /** Déplacement horizontal total (px), positif vers la droite. */
  dx: number;
  /** Vitesse horizontale au lâcher (px/ms), signée. */
  vitesse?: number;
  /** Actions fermées (fin de pile, profil déjà consommé) : rien ne part. */
  bloque?: boolean;
}

/** Au lâcher : la carte part-elle, et de quel côté ? `null` = elle revient au centre. */
export function decisionGlisse(g: GesteLache): SensGlisse | null {
  if (!g || g.bloque === true) return null;
  const dx = nombre(g.dx);
  const v = nombre(g.vitesse);
  const loin = Math.abs(dx) >= SEUIL_GLISSE_PX;
  const vif = Math.abs(dx) >= DISTANCE_MIN_VIVE_PX && Math.abs(v) >= SEUIL_VITESSE && Math.sign(v) === Math.sign(dx);
  if (!loin && !vif) return null;
  return dx > 0 ? 'like' : 'pass';
}

/** Position de départ de la carte (px), hors de l'écran du bon côté. */
export function decalageDepart(sens: SensGlisse, largeur: unknown): number {
  const l = Math.max(320, nombre(largeur));
  return (sens === 'like' ? 1 : -1) * Math.round(l * 1.4);
}

export interface StyleCarte {
  transform: string;
  transition: string;
}

/**
 * Le style de la carte pendant le geste. Avec « réduire les animations », la
 * carte suit le doigt sans rotation et part sans transition.
 */
export function styleCarte(dx: unknown, phase: 'repos' | 'glisse' | 'depart', reduit: boolean): StyleCarte {
  const x = nombre(dx);
  const rotation = reduit ? 0 : Math.max(-12, Math.min(12, x / 22));
  const transform = x === 0 && rotation === 0
    ? 'none'
    : `translate3d(${Math.round(x)}px, 0, 0) rotate(${rotation.toFixed(2)}deg)`;
  let transition = 'none';
  if (!reduit && phase === 'repos') transition = 'transform 220ms cubic-bezier(.2,.8,.2,1)';
  if (!reduit && phase === 'depart') transition = `transform ${DUREE_DEPART_MS}ms cubic-bezier(.4,0,1,1)`;
  return { transform, transition };
}

/** Intensité (0 → 1) du bouton du côté où l'on glisse : il grossit un peu sous le doigt. */
export function intensiteBouton(dx: unknown, cote: SensGlisse): number {
  const x = nombre(dx);
  if (cote === 'like' && x <= 0) return 0;
  if (cote === 'pass' && x >= 0) return 0;
  return Math.min(1, Math.abs(x) / SEUIL_GLISSE_PX);
}
