/**
 * 262 (point 5) — LA CHARTE DE L'ESPACE MEMBRE. Rencontre ouverte sous afroboost.com/rencontre
 * (mode intégré) prend le violet de l'espace, jamais l'ancien rose de Spordateur ; la couleur du
 * thème Firestore (settings/site.primaryColor, réglée pour le domaine autonome) n'y est pas lue.
 */
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';

export const VIOLET_ESPACE = '#B04FE0';

/** La couleur imposée par l'espace, ou null (domaine autonome : thème Firestore, comme avant). */
export function couleurImposee(integre: boolean = EN_MODE_INTEGRE): string | null {
  return integre ? VIOLET_ESPACE : null;
}
