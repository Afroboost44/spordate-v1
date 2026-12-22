/**
 * 252 — UNE SEULE FLÈCHE RETOUR À L'ÉCRAN.
 *
 * Quand une page a SA PROPRE flèche retour (conversation ouverte sur téléphone, profil d'une autre
 * personne), la flèche de l'en-tête se retire : on garde celle de la page (décision du coach).
 * La page le signale avec useFlecheDeLaPage(portee, actif) ; l'en-tête lit useFlechePageActive(zone).
 *   - portee 'partout' : la page montre sa flèche sur téléphone ET sur ordinateur ;
 *   - portee 'mobile'  : seulement sur téléphone (la flèche de la page est « md:hidden »).
 * Rien n'est appelé sur le réseau ; un simple compteur en mémoire, remis à zéro au démontage.
 */
import { useEffect, useSyncExternalStore } from 'react';

export type PorteeFleche = 'partout' | 'mobile';
export type ZoneEntete = 'mobile' | 'ordinateur';

const compteurs: Record<PorteeFleche, number> = { partout: 0, mobile: 0 };
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

/** Fonction pure : la flèche de l'en-tête de cette zone doit-elle se retirer ? */
export function flecheEnteteMasquee(c: Record<PorteeFleche, number>, zone: ZoneEntete): boolean {
  return c.partout > 0 || (zone === 'mobile' && c.mobile > 0);
}

/** Pour les tests : l'état courant des compteurs (copie). */
export function etatFleches(): Record<PorteeFleche, number> {
  return { ...compteurs };
}

export function signalerFlechePage(portee: PorteeFleche): () => void {
  compteurs[portee] += 1;
  prevenir();
  return () => { compteurs[portee] = Math.max(0, compteurs[portee] - 1); prevenir(); };
}

export function useFlecheDeLaPage(portee: PorteeFleche, actif = true): void {
  useEffect(() => (actif ? signalerFlechePage(portee) : undefined), [portee, actif]);
}

export function useFlechePageActive(zone: ZoneEntete): boolean {
  return useSyncExternalStore(
    (f) => { abonnes.add(f); return () => { abonnes.delete(f); }; },
    () => flecheEnteteMasquee(compteurs, zone),
    () => false,
  );
}
