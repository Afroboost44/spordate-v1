/** 331 — affiches SporDate de Découverte : données et choix PURS (testables sans le composant). */
export const CLE_AFFICHES_331 = 'sd331-affiches-vues';
export type Cible = 'profil' | 'partage' | 'reserver' | 'reserverDeux';
export interface Affiche331 { id: 'danse' | 'deux' | 'cours'; cadrage: string; cle: 'a1' | 'a2' | 'a3'; icone: 'coeur' | 'personne' | 'partager' | 'cal'; cible: Cible }

/** L'ordre et le contenu des affiches (textes : clés r331_*).
 *  336 — décision du coach (25/12) : l'affiche couples / à deux passe EN PREMIER, bouton « Réserver pour deux ». */
export const AFFICHES_331: readonly Affiche331[] = [
  { id: 'deux', cadrage: '50% 50%', cle: 'a2', icone: 'cal', cible: 'reserverDeux' },
  { id: 'danse', cadrage: '50% 50%', cle: 'a1', icone: 'personne', cible: 'profil' },
  { id: 'cours', cadrage: '50% 50%', cle: 'a3', icone: 'cal', cible: 'reserver' },
];

/** 336 — PHOTOS DES AFFICHES (choix du coach 25/12) : photos de Lucas Vuitel (Fête de la danse 2024), recadrées sans
 *  aucun enfant, servies par SporDate (public/affiches331), jamais par une adresse externe.
 *  La source « gérée par le coach » (choix A ou B, pas encore tranché) n'est PAS codée : quand elle existera, elle
 *  passera ici une table id -> chemin ; tout ce qui n'est pas un chemin local sûr retombe sur la photo par défaut. */
export const CREDIT_AFFICHES_331 = 'Photo : Lucas Vuitel - MaVu';
export const PHOTOS_DEFAUT_331: Readonly<Record<Affiche331['id'], string>> = {
  deux: '/affiches331/deux.jpg', danse: '/affiches331/danse.jpg', cours: '/affiches331/cours.jpg',
};
export type SourcePhotos331 = Partial<Record<Affiche331['id'], string>>;

/** PURE — un chemin local sûr : « /… » sans « // », sans « .. », sans schéma ni guillemet. */
export function cheminLocalSur(c: unknown): c is string {
  return typeof c === 'string' && /^\/[A-Za-z0-9._\-/]+$/.test(c) && !c.startsWith('//') && !c.includes('..');
}

/** PURE — la photo d'une affiche (préfixée par le basePath) et si le crédit Lucas Vuitel s'affiche. */
export function photoAffiche331(id: Affiche331['id'], base = '', source?: SourcePhotos331): { src: string; credit: boolean } {
  const b = (base || '').replace(/\/+$/, '');
  const choisie = source?.[id];
  if (cheminLocalSur(choisie)) return { src: `${b}${choisie}`, credit: false };
  return { src: `${b}${PHOTOS_DEFAUT_331[id]}`, credit: true };
}

/** PURE — la page existante ouverte par le bouton de l'affiche. */
export function cheminAffiche331(cible: Cible, espaceMembre: boolean): string {
  if (cible === 'profil') return '/profile';
  if (cible === 'partage') return '/share';
  // 339 — « Réserver un cours » (affiche 3) : TOUJOURS les activités (/rencontre/activities, basePath ajouté par Next).
  if (cible === 'reserver') return '/activities';
  // 336 — « Réserver pour deux » : la page existante du lot 259 dans l'espace ; hors espace, les activités.
  return espaceMembre ? '/reserver' : '/activities';
}

