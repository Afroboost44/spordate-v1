/**
 * 326 (GO du coach, 24/12) — « Activités » selon l'entrée : depuis l'espace = UNIQUEMENT les cours Afroboost du
 * coach du membre (coach décidé par le serveur) ; entrée directe = partenaires, comme avant.
 * Exécution : npx tsx tests/design218/r326-activites-coach.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decisionEntree, modeActivites, urlEspaceMembre, VALEUR_ESPACE_326 } from '../../src/lib/duo259/entree326';
import { defaultTranslations } from '../../src/context/LanguageContext';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
const B = '/rencontre';

// A — le repère d'entrée
v('A1 ?depuis=espace -> espace', decisionEntree('?depuis=espace', `${B}/discovery`, B) === 'espace');
v('A2 repère dans next (pont, jeton t) -> espace', decisionEntree(`?t=abc&next=${encodeURIComponent('/discovery?depuis=espace')}`, B, B) === 'espace');
v('A3 repère dans next non encodé (repli serveur) -> espace', decisionEntree('?t=abc&next=/discovery?depuis=espace', B, B) === 'espace');
v('A4 pont SANS repère (vitrine, chat) -> effacer', decisionEntree(`?t=abc&next=${encodeURIComponent('/profile')}`, B, B) === 'effacer');
v('A5 accueil de SporDate tapé, sans repère -> effacer', decisionEntree('', B, B) === 'effacer' && decisionEntree('', `${B}/`, B) === 'effacer');
v('A8 page préparée par l\'espace (327, pont327=1) -> espace', decisionEntree('?pont327=1', `${B}/discovery`, B) === 'espace' && decisionEntree('?pont327=2', `${B}/discovery`, B) === 'espace');
v('A9 le repère est re-noté à l\'affichage de la page préparée (327)', /prerenderingchange', \(\) => noterEntree\(\)/.test(require('fs').readFileSync('src/lib/duo259/entree326.ts', 'utf8')));
v('A6 page interne rechargée sans repère -> garder', decisionEntree('', `${B}/activities`, B) === 'garder');
v('A7 autre valeur (depuis=x) -> pas espace', decisionEntree('?depuis=x', `${B}/activities`, B) === 'garder');

// B — le mode de la page
const m = (integre: boolean, repere: string | null, sessionEspace: boolean) => modeActivites({ integre, repere, sessionEspace });
v('B1 intégré + repère + session d’espace -> coach', m(true, VALEUR_ESPACE_326, true) === 'coach');
v('B2 session d’espace seule (ancienne session qui traîne), sans repère -> partenaires', m(true, null, true) === 'partenaires');
v('B3 repère forgé SANS session d’espace -> partenaires', m(true, VALEUR_ESPACE_326, false) === 'partenaires');
v('B4 domaine autonome -> partenaires', m(false, VALEUR_ESPACE_326, true) === 'partenaires');

// C — « Réserver » mène à l’espace du membre (Q2)
v('C1 /espace/<code> en mode intégré', urlEspaceMembre('AFR-AWA326', true) === '/espace/AFR-AWA326');
v('C2 code bizarre -> accueil, jamais une adresse fabriquée', urlEspaceMembre('../x?y', true) === '/' && urlEspaceMembre(null, true) === '/');
v('C3 domaine autonome -> afroboost.com', urlEspaceMembre('AFR-AWA326', false, 'https://afroboost.com') === 'https://afroboost.com/espace/AFR-AWA326');

// D — sources
const page = lire('app/activities/page.tsx');
const coach = lire('components/duo259/ActivitesCoach326.tsx');
const espace = lire('lib/duo259/espace.ts');
const pont = lire('components/BridgeAutoLogin.tsx');
v('D1 la page lit l’entrée après le montage, sans dépendance (aucune boucle)', /useEffect\(\(\) => \{ setMode326\(entreeParEspace\(\) \? 'coach' : 'partenaires'\); \}, \[\]\)/.test(page));
v('D2 depuis l’espace : la liste du coach remplace la page partenaires', page.includes("if (mode326 === 'coach') return <ActivitesCoach326 />;"));
v('D3 aucune lecture Firestore des partenaires en mode coach', /if \(mode326 !== 'partenaires'\) return;/.test(page) && /\}, \[mode326\]\);/.test(page));
v('D4 la liste vient de chargerCatalogue (/api/duo259/cours, coach décidé par le serveur)', coach.includes('chargerCatalogue()') && espace.includes("appeler<Catalogue259>('/cours', {})"));
v('D5 le navigateur n’envoie AUCUN coach (corps : code + slug de la session seulement)', !/coach/i.test(espace.slice(espace.indexOf('async function appeler'), espace.indexOf('export async function chargerCatalogue'))));
v('D6 aucun lien partenaire depuis l’espace (Q3)', !/\/activities|partner|partenaire/i.test(coach.replace(/\/\*[\s\S]*?\*\//g, '')));
v('D7 « Réserver pour deux » -> /reserver?cours=… (339 : &pour=deux)', coach.includes('href={`/reserver?cours=${encodeURIComponent(c.course_id)}&pour=deux`}'));
v('D8 aucune couleur codée en dur (jetons var(--sv-*) seulement)', !/#[0-9a-fA-F]{3,8}\b/.test(coach));
v('D9 icônes en SVG, aucun emoji', /<svg/.test(coach) && !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(coach));
v('D10 aucun prix calculé, aucun paiement ouvert ici', !/ouvrirPaiement|prix_place|montant\(/.test(coach));
v('D12 routes du site fermées (404) : l’espace, jamais les partenaires', /statut === 404 \? 'ferme'/.test(coach));
v('D13 aucun squelette / rectangle gris pendant l’attente (décision 329)', !/squelette/.test(coach.replace(/\/\/.*$/gm, '')));
v('D11 le pont note l’entrée (mode intégré)', pont.includes('if (EN_MODE_INTEGRE) noterEntree();'));

// E — traductions
const cles = [...new Set([...coach.matchAll(/t\('(r326_[a-z_]+)'/g)].map((x) => x[1]))];
v('E1 des clés r326_ sont utilisées', cles.length >= 10, cles.length);
for (const lang of ['fr', 'en', 'de'] as const) {
  const manq = cles.filter((k) => typeof defaultTranslations[lang][k] !== 'string' || !defaultTranslations[lang][k].trim());
  v(`E2 ${lang} : chaque clé est traduite`, manq.length === 0, manq);
}
const css = lire('app/globals.css');
const bloc = css.slice(css.indexOf('/* 326'));
v('F1 animations coupées si « réduire les animations »', /prefers-reduced-motion: reduce/.test(bloc));
v('F2 aucune nouvelle couleur dans le CSS 326', !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(bloc));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
