/**
 * 262 (point 5) — Rencontre sous afroboost.com/rencontre : la charte de l'espace (violet #B04FE0),
 * jamais l'ancien rose (#D91CD2, rgba(217,28,210), #E91E63, pink-/fuchsia-/rose-).
 * Exécution : npx tsx tests/design218/r262-couleurs.test.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { couleurImposee, VIOLET_ESPACE } from '../../src/lib/theme/espace';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const fichiers: string[] = [];
const parcourir = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) parcourir(p); else if (/\.(tsx?|css)$/.test(n) && !/\.test\./.test(n)) fichiers.push(p); } };
parcourir(SRC);
// Hors écrans : e-mails (lib/email, routes d'API) et la valeur par défaut du domaine autonome (thème, favicon).
const HORS = /^(lib\/email\/|app\/api\/|lib\/theme\/server\.ts$|app\/icon\.tsx$)/;
const ROSE = /#d91cd2|217,\s*28,\s*210|217_28_210|#e91e63|\b(from|to|via|bg|text|border|ring|fill|stroke)-(pink|fuchsia|rose)-\d/i;
const restes: string[] = [];
for (const f of fichiers) {
  const r = relative(SRC, f);
  if (HORS.test(r)) continue;
  readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).split('\n').forEach((l, i) => {
    const code = l.replace(/\/\*.*?\*\/|\{\/\*.*?\*\/\}/g, '').replace(/^\s*(\*|\/\/|\/\*).*$/, '').replace(/\s\/\/.*$/, '');
    if (r === 'app/globals.css' && /--accent-color:\s*#D91CD2/.test(code)) return; // défaut du domaine autonome, réécrit en mode intégré
    if (ROSE.test(code)) restes.push(`${r}:${i + 1}`);
  });
}
v('A1 aucun ancien rose dans le code des écrans (hors commentaires et e-mails)', restes.length === 0, restes.slice(0, 20));
v('B1 mode intégré : le violet de l’espace est imposé', couleurImposee(true) === '#B04FE0' && VIOLET_ESPACE === '#B04FE0');
v('B2 domaine autonome : rien d’imposé (thème Firestore, comme avant)', couleurImposee(false) === null);
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
v('B3 le thème du serveur passe par la couleur imposée', /couleurImposee\(\) \|\| await getCachedPrimaryColor\(\)/.test(lire('lib/theme/server.ts')));
v('B4 le thème du navigateur ne relit pas Firestore en mode intégré', /const imposee = couleurImposee\(\);\s*if \(imposee\) \{ applyAccentColor\(imposee\); return; \}/.test(lire('components/ThemeProvider.tsx')));
// 271 (retour Cowork 22:57, règle du coach : JAMAIS de nouvelle couleur) : ni #7A2FA8, ni orange ajouté pour la salsa.
v('C1 aucune teinte #7A2FA8 dans les écrans', !fichiers.some((f) => /#7a2fa8/i.test(readFileSync(f, 'utf8'))));
v('C2 salsa : couleur de la charte (accent / violet), pas d’orange', /salsa:[^\n]*color: 'from-accent to-purple-600'/.test(lire('types/firestore.ts')));
v('C3 palettes admin : seulement des teintes déjà présentes (#A19E98 gris de la charte, #B04FE0 violet de l’espace)',
  /'var\(--accent-color\)', '#A19E98', '#9C27B0'/.test(lire('app/admin/revenue/page.tsx')) && /'var\(--accent-color\)', '#B04FE0', '#7B1FA2'/.test(lire('app/admin/manage/page.tsx')));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
