/**
 * 218 — RE-3 PROFIL au nouveau design. Exécution : npx tsx tests/design218/re3-profil.test.ts
 * Lecture du code source : nouveau design ET aucune fonction perdue.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const S = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'profile', 'page.tsx'), 'utf8');
const RENDU = S.slice(S.indexOf('  return (\n    <div className="d218'));

v('A1 page sous la classe du nouveau design', RENDU.length > 0);
v('A2 nom en serif, ligne « selfie vérifié · ville » avec icône SVG', /<h1 className="d218-titre[^"]*"/.test(RENDU) && /<Icone218 nom="bouclier"/.test(RENDU));
v('A3 « Modifier mon profil » (pilule fine) ouvre l’édition', /onClick=\{\(\) => setEdition\(\(e\) => !e\)\}/.test(RENDU) && /t\('d218_profil_modifier'\)/.test(RENDU));
v('A4 résumé en 4 lignes : Sports, Danses, Niveau, Je cherche', ['sports', 'danses', 'niveau', 'je_cherche'].every((x) => S.includes(`{ cle: t('d218_profil_${x}')`)) && /<span className="d218-petit">\{l\.cle\}<\/span>/.test(RENDU));
v('A5 l’édition est repliée par défaut', /useState\(false\);\s*\/\/ 218 — édition repliée/.test(S) && /\{(edition|editionOuverte) && \(/.test(RENDU) && /const editionOuverte = edition \|\| infosRencontre;/.test(S)); // 252 : ouverte d'office seulement dans « Infos Rencontre »
v('A6 « Plus sur moi » replié (accordéon)', /<Accordion type="single" collapsible/.test(RENDU) && /t\('profile_more_about_you'\)/.test(RENDU));
v('A7 « ⋯ » du profil (+ admin si admin)', /<MenuPoints actions=\{actionsPoints\} \/>/.test(RENDU) && /href: '\/admin\/manage'/.test(S));
v('A8 plus aucun émoji de danse ni de niveau', !/\p{Extended_Pictographic}/u.test(S) && !/emoji/.test(S.slice(S.indexOf('const DANCE_STYLES'), S.indexOf('export default function'))));
v('A9 plus de rose, de cyan ni de dégradé', !/text-accent|bg-accent|border-accent|cyan-|bg-gradient|#E91E63|#1A1A1A/.test(S));
v('A10 enregistrer : pilule papier', /onClick=\{handleSave\}[\s\S]{0,120}className="d218-pilule/.test(RENDU));

v('B1 avatar, badge vérifié, rappel « complète ton profil », aperçu', /<AvatarImage/.test(RENDU) && /profileComplete/.test(RENDU) && /setPreviewOpen\(true\)/.test(RENDU) && /<ProfilePreviewModal/.test(RENDU));
v('B2 onglets Profil / Parrainage / Confidentialité', ['value="profile"', 'value="referral"', 'value="privacy"'].every((x) => RENDU.includes(x)));
v('B3 bandeau selfie, carte Premium', /<UnverifiedBanner \/>/.test(RENDU) && /<ProfilePremiumCard/.test(RENDU));
v('B4 médias (photos, voix, vidéo), à propos, sports, danses + niveau, 3 questions', /<ProfileMediaArranger/.test(RENDU) && /setDisplayName/.test(RENDU) && /toggleSport\(sport\)/.test(RENDU) && /toggleDance\(dance\.id\)/.test(RENDU) && /setDanceLevel/.test(RENDU) && /handleEditPrompts/.test(RENDU));
v('B5 parrainage : crédits, code, lien, QR, créateur', /referralCode/.test(RENDU) && /<QRCodeButton/.test(RENDU) && /href="\/creator\/dashboard"/.test(RENDU));
v('B6 confidentialité : sécurité, IA, push, suppression', /<ProfileSafetySection/.test(RENDU) && /handleAiOptInToggle/.test(RENDU) && /<PushOptInSwitch/.test(RENDU) && /href="\/profile\/delete"/.test(RENDU));
v('B7 enregistreurs voix/vidéo, recadrage photo, déconnexion', /<VoicePromptRecorder/.test(RENDU) && /<VideoPromptRecorder/.test(RENDU) && /<ProfileImageCropper/.test(RENDU) && /Se déconnecter/.test(RENDU));
v('B8 préférences et réglages toujours atteignables (« ⋯ »)', /ACTIONS_POINTS\.profil/.test(S));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
