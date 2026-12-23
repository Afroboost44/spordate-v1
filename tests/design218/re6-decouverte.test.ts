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
v('A1 la page porte la classe d218 (mêmes jetons que /profile)', /<div className=\{`d218 /.test(page));
v('A2 titre en Newsreader (d218-titre-2) et texte au jeton papier', /<h1 className="d218-titre-2/.test(page) && /text-\[color:var\(--sv-papier\)\]/.test(page));
v('A3 259 : « Réserver » sous la carte, câblé comme avant hors espace membre', /data-testid="discovery-points-reserver"/.test(page) && page.includes('handleBookSession();'));
v('A4 plus de #E91E63 ni de #782a41', !/#E91E63|#782a41/i.test(page));
const hex = [...page.matchAll(/#[0-9a-fA-F]{6}\b/g)].filter((m) => !/var\(--[a-z0-9-]+,\s*$/.test(page.slice(Math.max(0, m.index! - 40), m.index!)));
v('A5 toute couleur hex restante est une valeur de repli dans un var()', hex.length === 0, hex.map((m) => m[0]));
v('A6 Like et Passer traduits', /aria-label=\{t\('d218_decouverte_like'\)\}/.test(page) && /aria-label=\{t\('d218_decouverte_passer'\)\}/.test(page));
v('A7 actions inchangées (Passer / Like / Chat direct)', ["void glisse.partir('pass');", "void glisse.partir('like');", 'onLike: handleLike', 'onPass: handlePass', 'void handleDirectChat();'].every((x) => page.includes(x)));
const sansCommentaires = page.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
v('A8 aucun émoji affiché (hors commentaires du code)', !EMOJI.test(sansCommentaires), sansCommentaires.match(new RegExp(EMOJI.source, 'gu')));
v('A9 plus de gris zinc ; plus de vert/jaune vifs sur la carte du profil', !/zinc-\d|bg-green-500\/(80|10)|bg-yellow-500/.test(page));
v('A10 aucun « Spordateur » dans les textes montrés ou partagés (hors code/commentaires)', !/['"`][^'"`\n]*Spordateur[^'"`\n]*['"`]/.test(sansCommentaires.replace(/^import .*$/gm, '').replace(/PRODID:[^\n]*/g, '').replace(/SpordateurLogo/g, '')));
v('A11 pastille « match » au nouveau design (verre sombre + papier)', /data-testid="discovery-badge-match"[^>]*bg-\[rgb\(10_10_11\/0\.6\)\]/.test(page));

// B — bandeau d'installation
const pwa = lire('components/PWARegister.tsx');
v('B1 une seule carte de bandeau, quelle que soit la variante', (pwa.match(/data-testid="pwa-bandeau"/g) || []).length === 1 && /data-variante=\{variante\}/.test(pwa));
v('B2 repliable (bouton + pastille, mémorisé pour la session)', /data-testid="pwa-bandeau-replier"/.test(pwa) && /data-testid="pwa-bandeau-replie"/.test(pwa) && /sessionStorage\.setItem\(BANDEAU_REPLIE_KEY/.test(pwa));
v('B3 refus mémorisé aussi pour la variante native', /const handleNativeDismiss = \(\) => \{[\s\S]{0,200}localStorage\.setItem\(IOS_BANNER_DISMISS_KEY/.test(pwa));
v('B4 beforeinstallprompt respecte un refus récent', /if \(bandeauRefuseRecemment\(\)\) \{/.test(pwa));
v('B5 plus de croix « × » en caractère ni d’émoji', !/>\s*×\s*</.test(pwa) && !EMOJI.test(pwa));
v('B7 une seule fenêtre d\'installation : en mode intégré, aucun bandeau Rencontre', /const BANDEAU_INSTALLATION_ACTIF = !EN_MODE_INTEGRE;/.test(pwa) && /const variante: [^=]+= !BANDEAU_INSTALLATION_ACTIF\s*\?\s*null/.test(pwa));
v('B8 l\'événement natif reste capté (pas de mini-barre du navigateur)', /e\.preventDefault\(\);\s*deferredPrompt = e;/.test(pwa));
const trad = readFileSync(join(SRC, 'context', 'LanguageContext.tsx'), 'utf8');
v('B9 titre d\'installation « SporDate » (FR/EN/DE), plus « Spordateur » (273)', (trad.match(/pwa_install_title: "[^"]*SporDate[^"]*"/g) || []).length === 3 && !/pwa_install_title: "[^"]*Spordateur/.test(trad));
v('B10 écran de démarrage « Rencontre »', !/>\s*Spordateur\s*</.test(pwa));
v('B6 au-dessus de la barre du bas', /bottom: 'calc\(var\(--d218-barre-h/.test(pwa));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
