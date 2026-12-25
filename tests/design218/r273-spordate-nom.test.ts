/**
 * 273 (décision du coach 23/12 08:04) — « Rencontre » devient « SporDate » PARTOUT où il s'affiche ; l'adresse
 * /rencontre ne change pas (basePath, pont, liens envoyés). Exécution : npx tsx tests/design218/r273-spordate-nom.test.ts
 * Lecture du code source : textes affichés, traductions FR/EN/DE, e-mails ; ce qui ne doit PAS bouger.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const RAC = join(__dirname, '..', '..');
const lire = (p: string) => readFileSync(join(RAC, p), 'utf8');
const trad = lire('src/context/LanguageContext.tsx');
const mails = lire('src/lib/email/templates.ts') + lire('src/lib/email/legacy.ts');
const ligne = (cle: string) => (trad.match(new RegExp(`\\b${cle}: "[^"]*"`, 'g')) || []);

// A — textes affichés
v('A1 titre d’onglet « SporDate · Afroboost »', /EN_MODE_INTEGRE \? 'SporDate · Afroboost'/.test(lire('src/lib/bridge/marque.ts')));
v('A2 barre du bas : libellé « SporDate » (deux barres)', (lire('src/lib/design218/navigation.ts').match(/label: 'SporDate'/g) || []).length === 2);
v('A3 en-tête : NOM_VISIBLE = « SporDate »', /const NOM_VISIBLE = 'SporDate';/.test(lire('src/components/layout/header.tsx')));
v('A4 pied de page, connexion, inscription, invitation introuvable : « SporDate »',
  />SporDate<\/span>/.test(lire('src/components/layout/footer.tsx')) && (lire('src/app/login/page.tsx').match(/d218-titre-2">SporDate</g) || []).length === 2
  && /d218-titre-2">SporDate</.test(lire('src/app/signup/page.tsx')) && /d218-sur">SporDate</.test(lire('src/app/invite/[id]/not-found.tsx')));
v('A5 accueil public : logo, en-tête et rubrique « SporDate »', (lire('src/components/landing/LandingPageClient.tsx').match(/SporDate/g) || []).length >= 4);
// B — traductions : chaque clé de marque, dans les trois langues, sans « Rencontre »
const CLES = ['d218_barre_rencontre', 'd218_infos_titre', 'pwa_install_title', 'premium_brand_label', 'payment_method_credits',
  'profile_card_premium_upgrade_title', 'profile_card_premium_active_title', 'payment_pack_starter_feat_1', 'partner_register_feature_visibility'];
for (const c of CLES) {
  const l = ligne(c);
  v(`B ${c} : 3 langues, « SporDate », plus « Rencontre »`, l.length === 3 && l.every((x) => /SporDate/.test(x) && !/Rencontre/.test(x)), l);
}
v('B10 le verbe « Rencontre quelqu’un » (accroche) reste un verbe', /site_tagline_meet: "Rencontre quelqu'un"/.test(trad));
// C — e-mails : la marque devient SporDate, la mention légale garde la raison sociale et l'IDE
v('C1 objets des e-mails : « sur SporDate », plus « sur Spordateur »', /sur SporDate`/.test(mails) && !/sur Spordateur`/.test(mails));
v('C2 salutation « membre SporDate »', /fr: 'membre SporDate'/.test(mails));
v('C3 339 mention des e-mails « © 2026 SporDate » + IDE (accord du coach 25/12), plus « Spordateur »', /© 2026 SporDate · Neuchâtel, Suisse · IDE : CHE-407\.097\.646/.test(mails) && !/© 2026 Spordateur/.test(mails));
v('C4 adresses spordateur.com inchangées', /contact@spordateur\.com/.test(mails));
// D — ce qui ne doit PAS bouger : l'adresse et les clés internes
v('D1 basePath toujours lu dans NEXT_BASE_PATH (/rencontre en production)', /process\.env\.NEXT_BASE_PATH/.test(lire('next.config.ts')));
v('D2 clés internes intactes (id « rencontre », clé de traduction)', /id: 'rencontre', cle: 'd218_barre_rencontre'/.test(lire('src/lib/design218/navigation.ts')));
// E — 273 lot 1c : pages qui étaient en cours chez R273 (partenaire, admin, partages de Découverte)
const sansComm = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const L1C = ['src/app/partner/login/page.tsx', 'src/app/partner/register/page.tsx', 'src/app/admin/manage/page.tsx', 'src/app/discovery/page.tsx'];
for (const f of L1C) {
  const code = sansComm(lire(f));
  v(`E ${f} : plus « Rencontre » / « Rencontres » / « Afroboost Rencontre » comme nom`,
    !/>\s*Rencontre\.?\s*<|Afroboost Rencontre|Mode (page )?Rencontres|Page Rencontres|section Rencontres/.test(code));
}
v('E5 en-têtes partenaire : « SporDate »', ['src/app/partner/login/page.tsx', 'src/app/partner/register/page.tsx'].every((f) => /<span className="text-lg">SporDate<\/span>/.test(lire(f))));
v('E6 catégorie de phrases « Rencontre » (un thème, pas le nom) inchangée', /rencontre: 'Rencontre'/.test(lire('src/lib/profile/prompts.ts')));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
