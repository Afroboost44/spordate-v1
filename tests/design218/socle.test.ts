/**
 * 218 — SOCLE DU NOUVEAU DESIGN DE RENCONTRE : barre du bas commune, en-tête, menus « ⋯ ».
 * Exécution : npx tsx tests/design218/socle.test.ts
 * Aucune action réelle : fonctions pures et lecture du code source.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ongletsBarre, ACTIONS_POINTS, urlCompteAfroboost, origineAfroboost } from '../../src/lib/design218/navigation';

let ok = 0, ko = 0;
const v = (l: string, c: boolean, d: unknown = '') => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l} ${d ? JSON.stringify(d) : ''}`); } };
const R = join(__dirname, '..', '..', 'src');
const src = (f: string) => readFileSync(join(R, f), 'utf8');
const EMOJI = /\p{Extended_Pictographic}/u;

// A — la barre du bas commune (décision du coach 21/12 10:01)
const integre = ongletsBarre({ integre: true, connecte: true });
v('A1 257 : quatre onglets, dans l’ordre des maquettes', integre.map((o) => o.label).join(',') === 'Accueil,Chat,Live,SporDate', integre.map((o) => o.label));
v('A2 jamais « BoostTribe » ni « Spordateur » dans la barre', !integre.some((o) => /boosttribe|spordateur/i.test(o.label)));
const integreHors = ongletsBarre({ integre: true, connecte: false });
v('A3 mode intégré : pages d’afroboost.com en chemins relatifs (252 : Chat connecté = /chat de Rencontre)', integre[0].href === '/' && integre[1].href === '/chat' && integreHors[1].href === '/?chat=1' && integre[2].href === '/live');
v('A4 Accueil, Live quittent l’application ; Chat (connecté) et « Rencontre » y restent', [0, 2].every((i) => integre[i].dehors) && !integre[1].dehors && integreHors[1].dehors && !integre[3].dehors);
v('A5 Rencontre : activités si connecté, accueil sinon', integre[3].href === '/activities' && ongletsBarre({ integre: true, connecte: false })[3].href === '/');
const autonome = ongletsBarre({ integre: false, connecte: true, origine: 'https://exemple.invalid/' });
v('A6 domaine autonome : afroboost.com en adresse complète', autonome[0].href === 'https://exemple.invalid/' && autonome[2].href === 'https://exemple.invalid/live');
v('A7 origine par défaut', origineAfroboost(false) === 'https://afroboost.com' && origineAfroboost(true, 'https://x.invalid') === '');

// B — les « ⋯ » ne mènent qu'à des pages EXISTANTES (aucune page inventée)
const pageExiste = (h: string) => h.startsWith('#') || existsSync(join(R, 'app', h.replace(/^\//, ''), 'page.tsx'));
for (const [ecran, liste] of Object.entries(ACTIONS_POINTS)) {
  v(`B1 ${ecran} : chaque action mène à une page qui existe`, liste.every((a) => pageExiste(a.href)), liste.filter((a) => !pageExiste(a.href)).map((a) => a.href));
  v(`B2 ${ecran} : libellés sans émoji`, !liste.some((a) => EMOJI.test(a.label)));
}
v('B3 profil : bloqués, contacts, selfie, réglages, suppression restent atteignables', ['/profile/blocks', '/profile/contacts', '/profile/verify-selfie', '/settings', '/profile/delete'].every((h) => ACTIONS_POINTS.profil.some((a) => a.href === h)));
v('B4 activités : préférences, inviter, aide', ['/preferences', '/share', '/help'].every((h) => ACTIONS_POINTS.activites.some((a) => a.href === h)));

// C — « Continuer avec mon compte Afroboost » = la route serveur existante, seulement en mode intégré
v('C1 mode intégré : route serveur du pont, avec la suite', urlCompteAfroboost(true) === '/api/spordate/enter?next=%2Factivities');
v('C2 domaine autonome : rien', urlCompteAfroboost(false) === null);
v('C3 une suite extérieure est refusée', urlCompteAfroboost(true, '//mechant.invalid') === '/api/spordate/enter?next=%2Factivities' && urlCompteAfroboost(true, 'https://x.invalid') === '/api/spordate/enter?next=%2Factivities');

// D — la barre du bas : collée en bas, zone sûre, marge de contenu, même sur ordinateur
const barre = src('components/layout/bottom-nav.tsx');
const css = src('app/globals.css');
v('D1 la barre utilise la barre commune 218', /ongletsBarre\(/.test(barre) && /className="d218-barre"/.test(barre));
v('D2 position fixe + zone sûre', /\.d218-barre \{ position: fixed;[^}]*bottom: 0;/.test(css) && /\.d218-barre \{[^}]*env\(safe-area-inset-bottom/.test(css) && /\.d218-barre \{[^}]*env\(safe-area-inset-bottom/.test(css));
v('D3 marge au bas du contenu (rien caché sous la barre)', /d218-barre-espace/.test(barre) && /\.d218-barre-espace \{ height: var\(--d218-barre-h\)/.test(css) && /--d218-barre-h: calc\(64px/.test(css));
v('D4 260 : la barre du site (sans cadre, 4 colonnes de 120 px au plus, centrées, téléphone et ordinateur)', !/md:hidden/.test(barre) && /\.d218-barre \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 120px\)\);[^}]*justify-content: center/.test(css) && /\.d218-barre \{[^}]*border: 0; background: var\(--sv-encre\)/.test(css));
v('D5 onglet courant annoncé (aria-current)', /aria-current=\{/.test(barre));
v('D6 aucune couleur en dur ni émoji dans la barre', !/#[0-9a-f]{6}/i.test(barre) && !EMOJI.test(barre));
v('D7 les pages d’afroboost.com s’ouvrent par un lien ordinaire, pas le routeur', /<a\b[\s\S]{0,80}href=\{o\.href\}/.test(barre));

// E — l'en-tête : « Rencontre », chat, emplacement « ⋯ », menu ; rien de retiré
const entete = src('components/layout/header.tsx');
v('E1 libellé visible « SporDate » (273 ; jamais « Spordateur » ni « Rencontre(s) » en titre)', /const NOM_VISIBLE = 'SporDate';/.test(entete) && !/\? 'Rencontres' : 'Spordateur'/.test(entete));
v('E2 252 : plus d’icône de chat dans l’en-tête (une seule : l’onglet Chat)', !/LienMessages/.test(entete) && !/Icone218 nom="chat"/.test(entete));
v('E3 emplacement des « ⋯ » dans les deux variantes de l’en-tête', (entete.match(/data-entete-points="(mobile|ordi)"/g) || []).length === 2);
v('E4 sur téléphone le menu existe aussi en mode autonome (la barre ne porte plus Activités/Profil)', /\{!avecPlus && <MenuIntegre \/>\}/.test(entete));
v('E5 sur téléphone, « Plus » (tiroirs 184) passe dans l’en-tête', /data-testid="ouvrir-plus-mobile"/.test(entete));
v('E6 le menu porte Rencontres, Profil, Premium ; Messages, Notifications et Activités une seule fois (onglet Chat, cloche, onglet Rencontre)', ['/activities', '/discovery', '/profile', '/premium', '/notifications'].every((h) => entete.includes(`"${h}"`)) && /DEJA_A_L_ECRAN = new Set\(\['\/chat', '\/notifications', '\/activities'\]\)/.test(entete));

// F — le menu « ⋯ » : composant unique, accessible, SVG seulement
const menu = src('components/design218/MenuPoints.tsx');
v('F1 bouton « ⋯ » accessible (libellé, zone 44 px)', /aria-label=\{t\('d218_points_aria'\)\}/.test(menu) && /d218-rond/.test(menu) && /data-testid="ouvrir-points"/.test(menu));
v('F2 réutilise le menu déroulant existant (aucun nouveau menu)', /@\/components\/ui\/dropdown-menu/.test(menu));
v('F3 se place dans l’en-tête quand il existe', /querySelectorAll<HTMLElement>\('\[data-entete-points\]'\)/.test(menu) && /createPortal/.test(menu));
const icones = src('components/design218/Icone218.tsx');
v('F4 icônes au trait, sans émoji ni couleur en dur', /stroke="currentColor"/.test(icones) && !EMOJI.test(icones) && !/#[0-9a-f]{6}/i.test(icones));

// G — mesures du 21/12 (captures 360 et 1280)
{
  const css = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'globals.css'), 'utf8');
  const chat = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'chat', 'page.tsx'), 'utf8');
  const h = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'layout', 'header.tsx'), 'utf8');
  v('G1 /chat retire la hauteur de la barre (zone de saisie visible)', /--d218-barre-h:/.test(css) && /h-\[calc\(100dvh-var\(--d218-entete-h\)-var\(--d218-barre-h\)\)\]/.test(chat));
  // 257 — en-tête des maquettes : ☰, ←, titre, puis QR et cloche ; crédits et langue dans le menu.
  const debut = h.indexOf('data-testid="entete-257"');
  const ligne = h.slice(debut, h.indexOf('</header>', debut));
  const ordre = ['data-testid="menu-integre"', '<RetourAfroboost compact />', 'data-testid="entete-titre"', 'data-testid="entete-qr"', 'data-testid="entete-cloche"'];
  const pos = ordre.map((x) => (x.includes('menu-integre') ? h.indexOf(x) : ligne.indexOf(x)));
  v('G2 257 : ☰ (menu, à gauche), ←, titre, QR, cloche — crédits et langue dans le menu', debut > 0 && /<MenuIntegre \/>/.test(ligne) && pos.slice(1).every((p, i, a) => p > 0 && (i === 0 || p > a[i - 1])) && !/<CreditsBadge|NotificationBadge/.test(ligne) && /menu-langue-\$\{code\}/.test(h) && /side="left"/.test(h));
}
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
