import { redirect } from 'next/navigation';

/**
 * 163 — /dashboard était une maquette figée remplie de FAUX profils (« Jessica, 28,
 * New York »…). Trois endroits y envoyaient de vrais membres : le retour après
 * paiement d'une invitation et les liens de deux e-mails de rappel. Ils pointent
 * désormais vers les vraies pages ; cette adresse reste valable (anciens e-mails,
 * favoris) et renvoie vers la page d'accueil réelle du membre, celle où mène la
 * connexion (`/login` → `/activities`). Le sous-chemin (/rencontre) est ajouté
 * automatiquement par Next.js.
 */
export default function DashboardPage(): never {
  redirect('/activities');
}
