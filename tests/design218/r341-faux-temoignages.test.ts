/**
 * 341 — Faux témoignages retirés de SporDate. Exécution : npx tsx tests/design218/r341-faux-temoignages.test.ts
 * Le coach l'a confirmé : « Amina K. — Genève » et les trois autres avis n'étaient pas de vrais membres.
 * Ce test interdit leur retour (noms, titre, section, entrée du menu « ⋯ »), dans tout src/.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}${d !== undefined ? ' ' + JSON.stringify(d) : ''}`); } };
const RACINE = join(__dirname, '..', '..');
const lire = (r: string) => readFileSync(join(RACINE, r), 'utf8');
const fichiers: string[] = [];
const parcourir = (d: string) => { for (const n of readdirSync(join(RACINE, d))) { const r = `${d}/${n}`; if (statSync(join(RACINE, r)).isDirectory()) parcourir(r); else if (/\.(tsx?|json|md)$/.test(n)) fichiers.push(r); } };
parcourir('src');

// A — les noms et le titre inventés ne reviennent nulle part dans src/
const INTERDITS: [string, RegExp][] = [
  ['Amina', /Amina/],
  ['Karim D.', /Karim D\./],
  ['Léa M. / Lea M.', /L[ée]a M\./],
  ['David N.', /David N\./],
  ['« Ils bougent déjà ensemble »', /bougent d[ée]j[àa] ensemble/i],
];
for (const [nom, re] of INTERDITS) { const ou = fichiers.filter((f) => re.test(lire(f))); v(`A ${nom} absent de src/`, ou.length === 0, ou); }

// B — la section et ses traces ont disparu de l'accueil
const L = lire('src/components/landing/LandingPageClient.tsx');
v('B1 plus de liste TESTIMONIALS dans l’accueil', !/TESTIMONIALS/.test(L));
v('B2 plus de section #stories', !/id="stories"/.test(L));
v('B3 plus de titre testimonialsTitle affiché', !/testimonialsTitle/.test(L));
v('B4 plus de portrait Unsplash « crop=face » (photos des faux membres)', !/crop=face/.test(L));
v('B5 les sections voisines restent (méthode, activités, Suisse)', /id="method"/.test(L) && /id="activities"/.test(L) && /site\.swissTitle/.test(L));
v('B6 la section Suisse garde le filet de la charte (alternance conservée)', /\{\/\* ── SUISSE ──[^\n]*\*\/\}\n\s*<section className="py-14 md:py-20 border-t border-\[color:var\(--sv-filet\)\]">/.test(L));
v('B7 aucun émoji, aucune couleur codée en dur ajoutée dans l’accueil', !/\p{Extended_Pictographic}/u.test(L) && !/#[0-9a-fA-F]{6}\b/.test(L.replace(/var\([^)]*\)/g, '')));

// C — le menu « ⋯ » de l'accueil ne pointe plus vers une section disparue
const N = lire('src/lib/design218/navigation.ts');
v('C1 plus d’entrée « Témoignages » dans le « ⋯ » de l’accueil', !/id: 'temoignages'/.test(N) && !/#stories/.test(N));
v('C2 les autres entrées restent (méthode, activités, partenaires)', ["id: 'methode'", "id: 'activites'", "id: 'partenaires'"].every((x) => N.includes(x)));

// D — la structure admin existante est gardée, mais vide : rien d'inventé par défaut
const A = lire('src/app/admin/manage/page.tsx');
const def = A.slice(A.indexOf('const DEFAULT_SITE'), A.indexOf('swissTitle', A.indexOf('const DEFAULT_SITE')));
v('D1 éditeur admin des avis gardé (structure existante)', /admin_manage_site_testimonials/.test(A) && /testimonial\$\{i\}Name/.test(A));
v('D2 valeurs par défaut des avis toutes vides', /testimonialsTitle: ""/.test(def) && [1, 2, 3, 4].every((i) => new RegExp(`testimonial${i}Name: "", testimonial${i}City: "", testimonial${i}Text: "", testimonial${i}Sport: ""`).test(def)));

console.log(`${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
