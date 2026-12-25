/**
 * 260 — retouches après l'audit Chrome du lot 257 (Rencontre) : note de maquette retirée, titre de
 * l'onglet, barre du bas identique à celle du site. Exécution : npx tsx tests/design218/r260-retouches.test.ts
 * Lecture du code source (et des icônes du site à la tête du lot, si le dépôt du site est là).
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
const trad = lire('context/LanguageContext.tsx');
const page = lire('app/discovery/page.tsx');
const barre = lire('components/layout/bottom-nav.tsx');
const css = lire('app/globals.css');
const layout = lire('app/layout.tsx');

v('1a la note « Ici, l’onglet Chat ouvre… » n’existe plus (page ni traductions)', !/onglet Chat ouvre|Chat tab opens|d218_decouverte_legende/.test(trad + page));
v('1b aucune autre note de maquette copiée', !/Anneau violet|Un seul « Où pratiquer|Un seul Où pratiquer|\[À confirmer/.test(trad + page + barre));
v('7a onglet : « SporDate · Afroboost » en mode intégré (273)', /EN_MODE_INTEGRE \? 'SporDate · Afroboost'/.test(lire('lib/bridge/marque.ts')) && /default: NOM_ONGLET/.test(layout) && /template: `%s · \$\{NOM_ONGLET\}`/.test(layout));
v('7b plus de « — Spordateur » doublé dans les titres d’onglet des pages', ['app/activities/[id]/page.tsx', 'app/sessions/[sessionId]/page.tsx', 'app/invite/[id]/page.tsx', 'app/sessions/layout.tsx']
  .every((p) => !/^\s*title: [`'][^`']*— Spordateur[`'],/m.test(lire(p))));
v('8a icônes au trait 2, 22 px, comme le SvgIcon du site', /width=\{22\} height=\{22\}/.test(barre) && /strokeWidth=\{2\}/.test(barre) && !/Icone218/.test(barre));
v('8b écarts du site (256 E13) : collée en bas sans cadre, 4 × 120 px centrées, 6/8/6 (10 sur ordinateur), onglets 52 px',
  /left: 0; right: 0; bottom: 0;/.test(css) && /repeat\(4, minmax\(0, 120px\)\)/.test(css) && /padding: 6px 8px calc\(6px/.test(css) && /padding: 6px 8px 10px/.test(css) && /min-height: 52px/.test(css) && !/border-radius: 20px; background: var\(--sv-carte\); font-family/.test(css));
const SITE = '/Users/afroboost/af-259';
if (existsSync(SITE)) {
  const svg = execSync('git -C ' + SITE + ' show 2b2ecc38:frontend/src/components/SvgIcon.js', { encoding: 'utf8' });
  const trace = (n: string) => { const i = svg.indexOf(`  ${n}: (`); return svg.slice(i, svg.indexOf('),', i)).match(/d="[^"]+"|points="[^"]+"/g) || []; };
  const ici = (id: string) => { const i = barre.indexOf(`  ${id}: `); return barre.slice(i, barre.indexOf('\n', i)).match(/d="[^"]+"|points="[^"]+"/g) || []; };
  const paires: [string, string][] = [['accueil', 'home'], ['chat', 'messageCircle'], ['live', 'headphones']];   // 338 : SporDate = logo L1 (r338-logo-l1)
  const ecarts = paires.filter(([a, b]) => JSON.stringify(ici(a)) !== JSON.stringify(trace(b)));
  v('8c tracés IDENTIQUES à ceux de la barre du site (tête 2b2ecc38)', ecarts.length === 0, ecarts);
}
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
