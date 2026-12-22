/**
 * 218 — les textes ajoutés par le nouveau design passent par la traduction FR/EN/DE existante
 * (LanguageContext, clés d218_*). Exécution : npx tsx tests/design218/traductions.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaultTranslations } from '../../src/context/LanguageContext';
import { ongletsBarre, ACTIONS_POINTS } from '../../src/lib/design218/navigation';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
const FICHIERS = [
  'components/design218/MenuPoints.tsx', 'components/layout/bottom-nav.tsx', 'components/layout/header.tsx',
  'components/landing/LandingPageClient.tsx', 'app/activities/page.tsx', 'app/profile/page.tsx',
  'app/login/page.tsx', 'app/signup/page.tsx', 'app/invite/[id]/not-found.tsx', 'lib/design218/navigation.ts',
  'app/discovery/page.tsx', 'components/PWARegister.tsx',
];
const utilisees = new Set<string>();
for (const f of FICHIERS) for (const m of lire(f).matchAll(/'(d218_[a-z_]+)'/g)) utilisees.add(m[1]);
v('T1 des clés d218_ sont utilisées', utilisees.size >= 30, utilisees.size);
for (const lang of ['fr', 'en', 'de'] as const) {
  const manquantes = [...utilisees].filter((k) => typeof defaultTranslations[lang][k] !== 'string' || !defaultTranslations[lang][k].trim());
  v(`T2 ${lang} : chaque clé utilisée est traduite`, manquantes.length === 0, manquantes);
}
const diff = [...utilisees].filter((k) => defaultTranslations.en[k] === defaultTranslations.fr[k] && !/barre_(chat|live|rencontre)|profil_sports|profil_niveau/.test(k));
v('T3 l’anglais n’est pas une copie du français', diff.length === 0, diff);
const onglets = ongletsBarre({ integre: true, connecte: true });
v('T4 chaque onglet de la barre a sa clé', onglets.every((o) => utilisees.has(o.cle)));
const points = Object.values(ACTIONS_POINTS).flat();
v('T5 chaque entrée « ⋯ » a sa clé', points.every((a) => a.cle && utilisees.has(a.cle)), points.filter((a) => !a.cle).map((a) => a.id));
const sansT = [
  ['app/login/page.tsx', />\s*(Continuer avec mon compte Afroboost|Pour les coachs Afroboost)\s*</],
  ['app/signup/page.tsx', />\s*(Continuer avec mon compte Afroboost|Pour les coachs Afroboost)\s*</],
  ['app/profile/page.tsx', /'Modifier mon profil'|'Selfie non vérifié'|>\s*Complète ton profil/],
  ['app/activities/page.tsx', />Rechercher<|Les cours de nos partenaires/],
  ['components/landing/LandingPageClient.tsx', />Se connecter<|>Selfie vérifié, blocage/],
  ['components/design218/MenuPoints.tsx', /aria-label="Plus d’actions"/],
  ['components/layout/bottom-nav.tsx', /aria-label="Sites Afroboost"|\{o\.label\}/],
  ['app/invite/[id]/not-found.tsx', />Invitation introuvable</],
] as const;
for (const [f, re] of sansT) v(`T6 ${f} : plus de texte nouveau écrit en dur`, !re.test(lire(f)));
const VISIBLES = ['premium_brand_label', 'profile_card_premium_upgrade_title', 'profile_card_premium_active_title', 'payment_pack_vip_feat_1', 'payment_pack_starter_feat_1', 'payment_pack_pro_feat_1', 'payment_pack_confort_feat_1', 'payment_method_credits', 'partner_register_feature_visibility'];
for (const lang of ['fr', 'en', 'de'] as const) {
  const fautifs = VISIBLES.filter((k) => /Spordateur|\p{Extended_Pictographic}/u.test(defaultTranslations[lang][k] ?? ''));
  v(`T7 ${lang} : pages du lot sans « Spordateur » ni émoji (Premium, Crédits, carte Premium du profil, inscription partenaire)`, fautifs.length === 0, fautifs);
}
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
