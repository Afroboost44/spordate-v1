/**
 * 241 — /discovery au nouveau design 218, bandeau d'installation unique.
 * Exécution : npx tsx tests/design218/re6-decouverte.test.ts — lecture du code source, aucune action réelle.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

// A — /discovery
const page = lire('app/discovery/page.tsx');
v('A1 la page porte la classe d218 (mêmes jetons que /profile)', /<div className="d218 min-h-\[calc\(100vh-4rem\)\]"/.test(page));
v('A2 titre en Newsreader (d218-titre-2) et texte au jeton papier', /<h1 className="d218-titre-2/.test(page) && /text-\[color:var\(--sv-papier\)\]/.test(page));
v('A3 « Réserver » en pilule principale, câblée comme avant', /className="d218-pilule flex-\[4\]/.test(page) && page.includes('onClick={handleBookSession}'));
v('A4 plus de #E91E63 ni de #782a41', !/#E91E63|#782a41/i.test(page));
const hex = [...page.matchAll(/#[0-9a-fA-F]{6}\b/g)].filter((m) => !/var\(--[a-z-]+,\s*$/.test(page.slice(Math.max(0, m.index! - 40), m.index!)));
v('A5 toute couleur hex restante est une valeur de repli dans un var()', hex.length === 0, hex.map((m) => m[0]));
v('A6 Like et Passer traduits', /aria-label=\{t\('d218_decouverte_like'\)\}/.test(page) && /aria-label=\{t\('d218_decouverte_passer'\)\}/.test(page));
v('A7 actions inchangées (Passer / Like / Chat direct)', ['onClick={handlePass}', 'onClick={handleLike}', 'onClick={handleDirectChat}'].every((x) => page.includes(x)));
const sansCommentaires = page.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
v('A8 aucun émoji affiché (hors commentaires du code)', !EMOJI.test(sansCommentaires), sansCommentaires.match(new RegExp(EMOJI.source, 'gu')));

// B — bandeau d'installation
const pwa = lire('components/PWARegister.tsx');
v('B1 une seule carte de bandeau, quelle que soit la variante', (pwa.match(/data-testid="pwa-bandeau"/g) || []).length === 1 && /data-variante=\{variante\}/.test(pwa));
v('B2 repliable (bouton + pastille, mémorisé pour la session)', /data-testid="pwa-bandeau-replier"/.test(pwa) && /data-testid="pwa-bandeau-replie"/.test(pwa) && /sessionStorage\.setItem\(BANDEAU_REPLIE_KEY/.test(pwa));
v('B3 refus mémorisé aussi pour la variante native', /const handleNativeDismiss = \(\) => \{[\s\S]{0,200}localStorage\.setItem\(IOS_BANNER_DISMISS_KEY/.test(pwa));
v('B4 beforeinstallprompt respecte un refus récent', /if \(bandeauRefuseRecemment\(\)\) \{/.test(pwa));
v('B5 plus de croix « × » en caractère ni d’émoji', !/>\s*×\s*</.test(pwa) && !EMOJI.test(pwa));
v('B6 au-dessus de la barre du bas', /bottom: 'calc\(var\(--d218-barre-h/.test(pwa));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
