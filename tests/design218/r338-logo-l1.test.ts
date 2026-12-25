/**
 * 338 — Exécution : npx tsx tests/design218/r338-logo-l1.test.ts
 * Logo L1 (S en deux lames) : barre du bas, logo de secours, Découverte vide ; GET /api/marque ne rend que l'adresse
 * du logo importé (Firebase Storage, https), jamais autre chose. Les cœurs « j'aime » ne changent pas.
 */
import { readFileSync } from 'node:fs';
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

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
