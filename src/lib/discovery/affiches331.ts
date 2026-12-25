/** 331 — affiches SporDate de Découverte : données et choix PURS (testables sans le composant). */
export const CLE_AFFICHES_331 = 'sd331-affiches-vues';
export type Cible = 'profil' | 'partage' | 'reserver' | 'reserverDeux';
export interface Affiche331 { id: 'danse' | 'deux' | 'cours'; cadrage: string; cle: 'a1' | 'a2' | 'a3'; icone: 'coeur' | 'personne' | 'partager' | 'cal'; cible: Cible }

/** L'ordre et le contenu des affiches (textes : clés r331_*).
 *  336 — décision du coach (25/12) : l'affiche couples / à deux passe EN PREMIER, bouton « Réserver pour deux ». */
export const AFFICHES_331: readonly Affiche331[] = [
  { id: 'deux', cadrage: '4% 50%', cle: 'a2', icone: 'cal', cible: 'reserverDeux' },
  { id: 'danse', cadrage: '47% 50%', cle: 'a1', icone: 'personne', cible: 'profil' },
  { id: 'cours', cadrage: '96% 50%', cle: 'a3', icone: 'cal', cible: 'reserver' },
];

/** PURE — la page existante ouverte par le bouton de l'affiche. */
export function cheminAffiche331(cible: Cible, espaceMembre: boolean): string {
  if (cible === 'profil') return '/profile';
  if (cible === 'partage') return '/share';
  // 336 — « Réserver pour deux » : la page existante du lot 259 dans l'espace ; hors espace, les activités (comme « Réserver un cours »).
  return espaceMembre ? '/reserver' : '/activities';
}

