/**
 * 327 — Espace Afroboost -> SporDate sans aucune image de chargement : la page est PRÉPARÉE par le navigateur (prerender).
 * Exécution : npx tsx tests/design218/r327-zero-chargement.test.ts — lecture des sources + rangement de l'onglet.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const pont = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'BridgeAutoLogin.tsx'), 'utf8');

v('1 le rangement de l\'onglet est gardé pour une page préparée (appelé au montage du pont)', /garderOngletApresPrerendu\(\); \/\/ 327/.test(pont));
v('2 seules l\'adresse de retour (252) et la pile sont concernées', /CLES_ONGLET_327 = \['rencontre-retour-origine', 'rencontre-pile'\]/.test(pont));
v('3 jeton déjà servi + session ouverte -> destination prévue (voile gardé)',
  /if \(!r\.ok\) \{[\s\S]{0,400}await dejaConnecte\(\)\) \{ poserSuiteDuVoile\(\); window\.location\.replace\(cibleDeja\); return; \}/.test(pont));
v('4 sinon, comme avant : le voile se lève (login habituel)', /await dejaConnecte\(\)\)[^\n]*\n\s*leverLeVoile\(\); return;/.test(pont));
v('5 la destination reste validée par cheminNextSur (jamais une adresse externe)', /const cibleDeja = cheminNextSur\(params\.get\('next'\), process\.env\.NEXT_PUBLIC_BASE_PATH\) \|\| DESTINATION;/.test(pont));

// Comportement : document préparé puis affiché, stockage d'onglet oublié par le navigateur -> remis.
(async () => {
  const mod = await import('../../src/components/BridgeAutoLogin');
  const ecouteurs: Record<string, () => void> = {};
  const doc = { prerendering: true, addEventListener: (n: string, f: () => void) => { ecouteurs[n] = f; } } as unknown as Document;
  const donnees = new Map<string, string>([['rencontre-retour-origine', '/espace/AFR-X'], ['rencontre-pile', '["/discovery"]']]);
  const st = { getItem: (k: string) => (donnees.has(k) ? donnees.get(k)! : null), setItem: (k: string, x: string) => { donnees.set(k, x); } } as unknown as Storage;
  mod.garderOngletApresPrerendu(doc, st);
  donnees.clear();                                   // le navigateur repart du stockage de l'onglet d'origine
  (doc as unknown as { prerendering: boolean }).prerendering = false; ecouteurs.prerenderingchange();
  v('6 à l\'affichage, l\'adresse de retour et la pile sont remises', donnees.get('rencontre-retour-origine') === '/espace/AFR-X' && donnees.get('rencontre-pile') === '["/discovery"]');
  const doc2 = { prerendering: false, addEventListener: () => { throw new Error('ne doit pas écouter'); } } as unknown as Document;
  let calme = true; try { mod.garderOngletApresPrerendu(doc2, st); } catch { calme = false; }
  v('7 page ordinaire (non préparée) : rien ne change', calme);
  donnees.set('rencontre-retour-origine', '/espace/AUTRE');
  const ec3: Record<string, () => void> = {}; const doc3 = { prerendering: true, addEventListener: (n: string, f: () => void) => { ec3[n] = f; } } as unknown as Document;
  mod.garderOngletApresPrerendu(doc3, st); donnees.set('rencontre-retour-origine', '/espace/ONGLET'); ec3.prerenderingchange();
  v('8 une valeur déjà présente dans l\'onglet n\'est jamais écrasée', donnees.get('rencontre-retour-origine') === '/espace/ONGLET');
  console.log(`\n${ok} PASS · ${ko} FAIL`); process.exit(ko ? 1 : 0);
})();
