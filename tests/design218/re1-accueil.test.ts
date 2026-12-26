/**
 * 218 — RE-1 ACCUEIL de Rencontre au nouveau design. Exécution : npx tsx tests/design218/re1-accueil.test.ts
 * Lecture du code source seulement. Vérifie : nouveau design appliqué ET aucune fonction perdue.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const S = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'landing', 'LandingPageClient.tsx'), 'utf8');
const RENDU = S.slice(S.indexOf('  return (\n    <div'));

// A — le nouveau design
v('A1 page sous la classe du nouveau design', /<div className="d218 min-h-screen">/.test(RENDU));
v('A2 titre principal en serif fin', /<h1 className="d218-titre/.test(RENDU));
v('A3 plus aucun bouton rose plein (bg-accent, couleur admin en fond, néon)', !/bg-accent|backgroundColor: site\.primaryColor|neon-glow|neon-text/.test(RENDU));
v('A4 plus de menu en MAJUSCULES espacées dans l’en-tête', !/tracking-widest uppercase text-white">Spordateur/.test(RENDU));
v('A5 « Commencer » (pilule papier) et « Se connecter » (pilule fine) côte à côte', /className="d218-pilule"[^>]*>\s*<Link href="\/signup">\{site\.ctaText\}/.test(RENDU.replace(/asChild /g, '')) || /<Link href="\/signup" className="d218-pilule"[^>]*>\{site\.ctaText\}<\/Link>/.test(RENDU));
v('A6 « Se connecter » visible dans le héros', /<Link href="\/login" className="d218-pilule-2"[^>]*>\{t\('d218_accueil_se_connecter'\)\}<\/Link>/.test(RENDU));
v('A7 ligne de confiance avec icône bouclier (SVG)', /<Icone218 nom="bouclier"/.test(RENDU));
v('A8 nom visible « Rencontre », jamais « Spordateur »', !/>Spordateur</.test(RENDU) && /Rencontre/.test(RENDU));
v('A9 photos en noir et blanc gardées (grille de 4 dans le héros)', /grayscale/.test(RENDU) && /site\.heroImage/.test(RENDU));
v('A10 aucun émoji', !/\p{Extended_Pictographic}/u.test(S));
v('A11 barre du bas commune sur l’accueil', /<BottomNav \/>/.test(RENDU));
v('A12 « ⋯ » de l’accueil (ancres + devenir partenaire)', /<MenuPoints actions=\{ACTIONS_POINTS\.accueil\} dansLaPage \/>/.test(RENDU));

// B — aucune fonction perdue
v('B1 réglages admin + temps réel gardés', /onSnapshot\(/.test(S) && /initialSite/.test(S));
v('B2 parrainage ?ref= gardé', /saveReferralCode\(ref\)/.test(S));
// 341 — la section Témoignages (#stories) est retirée : ses avis étaient inventés.
v('B3 sections Méthode / Activités gardées (ancres) ; Témoignages retirée (341)', ['id="method"', 'id="activities"'].every((x) => RENDU.includes(x)) && !RENDU.includes('id="stories"'));
v('B4 trois étapes, 8 activités, villes suisses (témoignages retirés, 341)', /site\.step3Title/.test(RENDU) && /FEATURED_ACTIVITIES\.map/.test(RENDU) && !/TESTIMONIALS/.test(S) && /SWISS_CITIES\.map/.test(RENDU));
v('B5 partenaires : « Devenir partenaire » et « Nous contacter » (fenêtre)', /href="\/partners"/.test(RENDU) && /setContactOpen\(true\)/.test(RENDU) && /<PartnerContactDialog/.test(RENDU));
v('B6 appel final et inscription gardés', /site\.ctaFinalButton/.test(RENDU));
v('B7 pied de page gardé (liens, réseaux, lien connexion)', /footer_section_legal/.test(RENDU) && /Instagram/.test(RENDU) && /footer_copyright/.test(RENDU));
v('B8 niveaux (débutant, intermédiaire, avancé) gardés', /landing_level_advanced/.test(RENDU));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
