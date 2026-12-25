/** 331 — affiches SporDate de Découverte : données et choix PURS (testables sans le composant). */
export const CLE_AFFICHES_331 = 'sd331-affiches-vues';
export type Cible = 'profil' | 'partage' | 'reserver';
export interface Affiche331 { id: 'danse' | 'deux' | 'cours'; cadrage: string; cle: 'a1' | 'a2' | 'a3'; icone: 'coeur' | 'personne' | 'partager' | 'cal'; cible: Cible }

/** L'ordre et le contenu des affiches (textes : clés r331_*). */
export const AFFICHES_331: readonly Affiche331[] = [
  { id: 'danse', cadrage: '47% 50%', cle: 'a1', icone: 'personne', cible: 'profil' },
  { id: 'deux', cadrage: '4% 50%', cle: 'a2', icone: 'partager', cible: 'partage' },
  { id: 'cours', cadrage: '96% 50%', cle: 'a3', icone: 'cal', cible: 'reserver' },
];

/** PURE — la page existante ouverte par le bouton de l'affiche. */
export function cheminAffiche331(cible: Cible, espaceMembre: boolean): string {
  if (cible === 'profil') return '/profile';
  if (cible === 'partage') return '/share';
  return espaceMembre ? '/reserver' : '/activities';
}

