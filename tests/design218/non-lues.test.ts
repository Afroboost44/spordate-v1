/**
 * 218 — règle 0 : rien de visible ne se perd. Sur téléphone, la cloche est rangée dans le menu ;
 * un petit point de non-lues s'affiche donc sur l'icône du menu (et sur « Plus » quand les tiroirs
 * sont allumés), avec le compteur EXISTANT : aucun nouvel appel au serveur (un seul onSnapshot).
 * Exécution : npx tsx tests/design218/non-lues.test.ts — lecture du code source.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const SRC = join(__dirname, '..', '..', 'src');
const badge = readFileSync(join(SRC, 'components', 'notifications', 'NotificationBadge.tsx'), 'utf8');
const h = readFileSync(join(SRC, 'components', 'layout', 'header.tsx'), 'utf8');

v('N1 le compteur existant est partagé (hook exporté)', /export function useNotificationsNonLues\(/.test(badge));
v('N2 toujours UNE seule écoute Firestore dans le badge', (badge.match(/onSnapshot\(/g) || []).length === 1);
v('N3 le badge accepte un compteur fourni et n’écoute pas alors', /nonLues\?: number/.test(badge) && /useNotificationsNonLues\([^)]*nonLues === undefined/.test(badge));
v('N4 l’en-tête lit le compteur une seule fois', (h.match(/useNotificationsNonLues\(/g) || []).length === 1);
const badges = h.match(/<NotificationBadge[^>]*\/>/g) || [];
v('N5 chaque cloche de l’en-tête reçoit ce compteur (pas d’écoute en double)', badges.length >= 1 && badges.every((b) => /nonLues=\{nonLues\}/.test(b)));
v('N6 257 : point de non-lues sur la cloche de l’en-tête (plus sur le menu)', /data-testid="entete-cloche"[\s\S]{0,200}nonLues > 0 && <PointNonLues \/>/.test(h) && !/data-testid="menu-integre"[\s\S]{0,200}PointNonLues/.test(h));
v('N7 257 : la cloche est dans l’en-tête, que les tiroirs soient allumés ou non', /data-testid="ouvrir-plus-mobile"[\s\S]{0,1600}data-testid="entete-cloche"/.test(h));
const point = h.slice(h.indexOf('function PointNonLues'), h.indexOf('function PointNonLues') + 600);
v('N8 couleur par variable CSS (aucune couleur en dur), annoncé aux lecteurs d’écran', /bg-\[color:var\(--/.test(point) && !/#[0-9a-fA-F]{3,6}/.test(point) && /data-testid="point-non-lues"/.test(point) && /sr-only/.test(point));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
