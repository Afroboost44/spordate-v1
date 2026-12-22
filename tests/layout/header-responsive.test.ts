/**
 * F1 — LE HEADER DÉBORDAIT, ET SEULEMENT POUR CERTAINS COMPTES.
 *
 * Exécution :
 *   npx tsx tests/layout/header-responsive.test.ts
 *
 * CE QUE CE BANC PROUVE
 * Le groupe d'actions du header desktop apparaît d'un coup à 768 px (`md:`),
 * avec TOUS ses boutons libellés. Mesuré en production, pour un compte à la
 * fois partenaire ET admin : le groupe réclame 715 px des 768 disponibles, et
 * avec « ← Afroboost / Rencontres » à gauche la barre déborde de 200 px à
 * 768, 148 à 820, 39 à 1024. Elle ne rentre qu'à partir de ~1100.
 *
 * Aucun de ces boutons ne cède : `whitespace-nowrap` sur chacun. Le défaut
 * était donc INVISIBLE pour un compte ordinaire — c'est pour cela qu'il a
 * survécu si longtemps.
 *
 *   A. les trois boutons libellés sont réservés à `xl`
 *   B. rien n'est retiré : le menu déjà présent les porte tous
 *   C. un seul menu par mode — jamais deux hamburgers
 *   D. le nom d'utilisateur se coupe au lieu de pousser
 *   E. l'essentiel reste visible à toutes les largeurs
 *   F. la portée : rien d'autre n'a bougé
 *
 * 241 — EN-TÊTE RÉDUIT (connecté) : retour + titre + 2 actions (messages + menu). Les trois
 * boutons libellés, les crédits, la cloche, la langue et le nom ne sont plus dans la barre :
 * ils vivent dans le MÊME menu (MenuIntegre), dans les deux modes. Les sections A, C, D, E et
 * F2 ont été réécrites en conséquence ; B (rien n'est retiré) est inchangée et reste la garde.
 *
 * Aucune action réelle : ce banc ne lit que du texte source.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let _p = 0, _f = 0;
function pass(l: string) { console.log(`PASS  ${l}`); _p++; }
function fail(l: string, d: string) { console.log(`FAIL  ${l} — ${d}`); _f++; }
function vrai(l: string, c: boolean, d = 'condition fausse') { if (c) pass(l); else fail(l, d); }
function faux(l: string, c: boolean, d = 'condition vraie') { if (!c) pass(l); else fail(l, d); }
function section(t: string) { console.log(`\n--- ${t} ---`); }

const racine = join(__dirname, '..', '..', 'src', 'components', 'layout');
const SRC = readFileSync(join(racine, 'header.tsx'), 'utf8');
const ADMIN = readFileSync(join(racine, 'AdminMenuLink.tsx'), 'utf8');

const D = SRC.indexOf('<div className="hidden items-center space-x-2 md:flex">');
const F = D >= 0 ? SRC.indexOf('<Sheet>', D) : -1;
const GROUPE = D >= 0 && F > D ? SRC.slice(D, F) : '';

section('A — 241 : plus aucun bouton libelle dans la barre (connecte)');
vrai('A0 le groupe d\'actions est lisible', GROUPE.length > 0);
faux('A1 Espace Partenaire n\'est plus dans la barre', /header_partner_space|href="\/partner\/offers"/.test(GROUPE));
faux('A2 Console admin n\'est plus dans la barre', /<AdminMenuLink variant="desktop" \/>/.test(GROUPE));
faux('A3 Deconnexion n\'est plus dans la barre', /onClick=\{handleLogout\}/.test(GROUPE));
vrai('A4 connecte : menu seulement (252 : plus d\'icone chat, c\'est l\'onglet Chat)', !/LienMessages/.test(SRC) && /\{isLoggedIn && !avecPlus && <MenuIntegre \/>\}/.test(GROUPE));

section('B — rien n\'est retire : le menu porte les trois');
const MI_D = SRC.indexOf('const MenuIntegre = () => (');
const MI_F = MI_D >= 0 ? SRC.indexOf('BUG #115', MI_D) : -1;
const MENU_INTEGRE = MI_D >= 0 && MI_F > MI_D ? SRC.slice(MI_D, MI_F) : '';
const SHEET = F >= 0 ? SRC.slice(F) : '';
vrai('B0 le menu integre est lisible', MENU_INTEGRE.length > 0);
vrai('B1 menu integre → Espace Partenaire', /header_partner_space/.test(MENU_INTEGRE));
vrai('B2 menu integre → Console admin', /<AdminMenuLink variant="mobile" \/>/.test(MENU_INTEGRE));
vrai('B3 menu integre → Deconnexion', /onClick=\{handleLogout\}/.test(MENU_INTEGRE));
vrai('B4 Sheet autonome → Espace Partenaire', /header_partner_space/.test(SHEET));
vrai('B5 Sheet autonome → Console admin', /<AdminMenuLink variant="mobile" \/>/.test(SHEET));
vrai('B6 Sheet autonome → Deconnexion', /onClick=\{handleLogout\}/.test(SHEET));
vrai('B7 Sheet autonome → langue', /settings_section_language/.test(SHEET));
vrai('B8 la variante mobile d\'AdminMenuLink existe toujours', /Console admin/.test(ADMIN));

section('C — un seul menu, jamais deux');
vrai('C1 le Sheet historique ne s\'ouvre plus qu\'hors connexion, en mode autonome', /\$\{EN_MODE_INTEGRE \|\| isLoggedIn \? 'hidden' : 'flex xl:hidden'\} items-center/.test(SRC));
faux('C2 il n\'est plus code mort', /<div className="md:hidden flex items-center">/.test(SRC));
vrai('C3 MenuIntegre est le menu des deux modes une fois connecte', /\{isLoggedIn && !avecPlus && <MenuIntegre \/>\}/.test(GROUPE));
faux('C4 aucun reste de condition « mode integre seulement » sur le menu', /\{EN_MODE_INTEGRE && isLoggedIn && !avecPlus && <MenuIntegre \/>\}/.test(GROUPE));

section('D — le nom ne pousse plus rien : il est dans le menu, coupe');
faux('D1 le nom n\'est plus dans la barre', /user\.displayName/.test(GROUPE));
vrai('D2 le menu coupe le nom au lieu de pousser', /<p className="text-sm font-medium truncate">\{user\.displayName\}<\/p>/.test(MENU_INTEGRE));

section('E — l\'essentiel reste atteignable');
vrai('E1 credits dans le menu', /<CreditsBadge \/>/.test(MENU_INTEGRE));
vrai('E2 257 : notifications = la cloche de l\'en-tete (maquettes), plus dans le menu (zero doublon)', !/<NotificationBadge/.test(MENU_INTEGRE) && /data-testid="entete-cloche"/.test(SRC) && !/<div className="md:hidden px-4 py-3/.test(MENU_INTEGRE));
vrai('E3 langue dans le menu', /menu-langue-\$\{code\}/.test(MENU_INTEGRE));
vrai('E3b hors connexion, la langue reste dans la barre', /Changer de langue/.test(GROUPE));
vrai('E4 retour Afroboost', /<RetourAfroboost \/>/.test(SRC));
vrai('E6 connecte, le menu porte les liens de l\'ancienne barre ; 252 : Messages (onglet Chat) et Notifications (cloche) une seule fois', /\.\.\.navLinks\.filter\(/.test(SRC) && /\.\.\.authenticatedLinks\.filter\(/.test(SRC) && !/href: "\/chat"/.test(SRC) && /DEJA_A_L_ECRAN/.test(SRC) && /isLoggedIn && liensMenuIntegre\.map/.test(MENU_INTEGRE));
vrai('E5 257 : un en-tete connecte unique, telephone ET ordinateur', /<header className="sticky top-0 z-40 w-full d218-entete-257"/.test(SRC));

section('F — LA PORTEE : rien d\'autre n\'a bouge');
vrai('F1 le header desktop garde son seuil d\'apparition (hors connexion)', /'hidden' : 'hidden md:block'\} sticky top-0 z-50/.test(SRC));
vrai('F2 la nav reste masquee en mode integre et une fois connecte', /\$\{EN_MODE_INTEGRE \|\| isLoggedIn \? 'hidden' : 'hidden md:flex'\}/.test(SRC));
vrai('F3 la deconnexion passe toujours par le meme appel', (SRC.match(/handleLogout/g) || []).length >= 3);
faux('F4 aucun second composant de navigation cree', /function\s+(NouvelleNav|TabletNav|MenuTablette)/.test(SRC));

console.log(`\n${_p} PASS · ${_f} FAIL`);
process.exit(_f === 0 ? 0 : 1);
