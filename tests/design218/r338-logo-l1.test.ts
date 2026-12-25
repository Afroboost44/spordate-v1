/**
 * 338 — Exécution : npx tsx tests/design218/r338-logo-l1.test.ts
 * Logo L1 (S en deux lames) : barre du bas, logo de secours, Découverte vide ; GET /api/marque ne rend que l'adresse
 * du logo importé (Firebase Storage, https), jamais autre chose. Les cœurs « j'aime » ne changent pas.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { adresseLogoPublique } from '../../src/lib/brand/logoPublic';
import { LAME_L1, OPACITE_LAME_BAS_L1 } from '../../src/lib/brand/logoL1';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const src = (...p: string[]) => readFileSync(join(__dirname, '..', '..', ...p), 'utf8');
const COEUR = 'M20.84 4.61';
const FB = 'https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/brand%2Fv1%2Fsource.png?alt=media&token=t';

v('L1 : tracé identique à l\'espace Afroboost', LAME_L1 === 'M43.5 6.2C31 2.6 10.4 3.6 7 15.4 5 22.6 11.6 26 23.6 25.2 19.6 22.8 18 19.6 20.4 16.8 24 12.6 32.6 10.6 43.5 6.2Z');
v('L1 : lame du bas à 70 %', OPACITE_LAME_BAS_L1 === 0.7);
const logo = src('src/components/LogoL1.tsx');
v('LogoL1 : deux lames, la seconde tournée d\'un demi-tour, currentColor', /DEMI_TOUR_L1/.test(logo) && /currentColor/.test(logo) && (logo.match(/d=\{LAME_L1\}/g) || []).length === 2);

const nav = src('src/components/layout/bottom-nav.tsx');
v('barre : plus de cœur pour SporDate', !nav.includes(COEUR));
v('barre : logo du réglage sinon L1, vide au repos, plein quand on est dans SporDate', /<LogoSporDate taille=\{22\} contour=\{!courant\} \/>/.test(nav));
const sec = src('src/components/SpordateurLogo.tsx');
v('logo de secours : L1 (rien d\'importé)', /return <LogoL1 className=\{className\} ariaLabel=\{ariaLabel\} \/>/.test(sec) && !/strokeWidth="3"/.test(sec));
v('logo importé : toujours prioritaire (useBrandLogos)', /getBestLogoUrl\(brand\)/.test(sec) && /if \(imageUrl\)/.test(sec));
const dec = src('src/app/discovery/page.tsx');
v('Découverte vide : L1', /data-testid="discovery-aucun-profil"[\s\S]{0,400}<LogoSporDate className="h-6 w-6/.test(dec) && !/<Heart\b/.test(dec));
v('« j\'aime » inchangés : bouton Like et notification match', /<Heart className="h-7 w-7 text-white fill-white" \/>/.test(src('src/components/ProfileActions.tsx'))
  && /case 'match':\s*\n\s*return <Heart/.test(src('src/components/notifications/NotificationsList.tsx')));

// GET /api/marque : seule l'adresse sort.
v('marque : rien d\'importé -> null', adresseLogoPublique(null) === null && adresseLogoPublique({}) === null);
v('marque : silhouette monochrome (fond transparent) d\'abord', adresseLogoPublique({ sourceUrl: FB + 's', monochrome512Url: FB }) === FB);
v('marque : sinon la source importée', adresseLogoPublique({ sourceUrl: FB, icon512Url: FB + 'x' }) === FB);
v('marque : jamais les variantes à fond noir (icon512 seul -> null)', adresseLogoPublique({ icon512Url: FB, icon192Url: FB }) === null);
v('marque : autre hôte refusé', adresseLogoPublique({ sourceUrl: 'https://evil.example/x.png' }) === null);
v('marque : http refusé', adresseLogoPublique({ sourceUrl: FB.replace('https', 'http') }) === null);
v('marque : javascript: et texte libre refusés', adresseLogoPublique({ sourceUrl: 'javascript:alert(1)' }) === null && adresseLogoPublique({ sourceUrl: 'pas une adresse' }) === null);
v('marque : type inattendu refusé', adresseLogoPublique({ sourceUrl: 42 as unknown as string }) === null);
v('LogoSporDate : suit useBrandLogos + même règle d\'adresse ; sinon L1 ; contour par érosion du masque',
  /useBrandLogos\(\)/.test(logo) && /adresseLogoPublique\(brand\)/.test(logo) && /if \(!adresse\) return <LogoL1/.test(logo) && /feMorphology[^>]*erode/.test(logo) && /maskType: 'alpha'/.test(logo));
const route = src('src/app/api/marque/route.ts');
v('route : GET seul, réponse { logo } uniquement, jamais de 500', /export async function GET\(\)/.test(route) && !/export async function (POST|PUT|PATCH|DELETE)/.test(route)
  && /NextResponse\.json\(\{ logo \}/.test(route) && /catch \{ logo = null; \}/.test(route));
v('route : cache public 60 s', /public, max-age=60/.test(route));

// Icônes FIXES du dépôt (favicon.ico, placeholder, badge des notifications) : L1, plus aucune ancienne version.
const ANCIENNES = new Set(['28fe3bf29bdf69d5ec12b667d9e63370c4e84464f4a95457356aaa07f38b6ecb','5b87b43cb91c50d5c8f97f7751b5cdba3bcb50d28a328c5c7109c00797653435','5c56c5e3c4c59c06e0ba3fdb0f551bc1161564e716a614159e57d18077fcfae0','7d69ca3678426023052e6fa17d7abdf0fc2c37eb9651644de0c9f32b9aafa02c','a2a7ea271b22f2a1a784064bcfc5a95575c9e280ca386655226e3c6ae10bd36b','ce57f6cc4c338f4c882698dad2b6ba45d4099bdb8ad1026123ef405214f4cbca','e65f306f5381f7a19da50c9b1e743ffe0d0fccf431bda1688982b4670754fe05','fb21372e4b581b5c535756baf43250b74121309746097363d7bb22f04a1064da']);
const empreinte = (p: string) => createHash('sha256').update(readFileSync(join(__dirname, '..', '..', p))).digest('hex');
const fixes = ['src/app/favicon.ico', 'public/icons/placeholder.png', 'public/icons/logo-badge-96.png'];
v('icônes fixes : aucune n\'est une ancienne version (cœur + flèche, S, carré rose)', fixes.every((f) => !ANCIENNES.has(empreinte(f))));
const dims = (p: string) => { const b = readFileSync(join(__dirname, '..', '..', p)); const o = b.indexOf(Buffer.from('IHDR')); return [b.readUInt32BE(o + 4), b.readUInt32BE(o + 8)]; };
v('icônes fixes : tailles gardées (32, 192, 96)', JSON.stringify([dims(fixes[0]), dims(fixes[1]), dims(fixes[2])]) === JSON.stringify([[32, 32], [192, 192], [96, 96]]));
const pub = readdirSync(join(__dirname, '..', '..', 'public', 'icons')).sort();
v('public/icons : seulement le placeholder et le badge (rien d\'autre d\'ancien)', JSON.stringify(pub) === JSON.stringify(['logo-badge-96.png', 'placeholder.png']));
v('cache : placeholder ?v=41 partout et SW v41 (les anciennes icônes sont purgées)', !/placeholder\.png\?v=(35|40)/.test(src('src/app/layout.tsx') + src('src/app/manifest.ts') + src('public/sw.js'))
  && /const SW_VERSION = 'v41'/.test(src('public/sw.js')));

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
