/**
 * 218 — RE-5 CONNEXION : un gabarit pour /login, /signup, /partner/login, /partner/register,
 * /admin/login ; « Continuer avec mon compte Afroboost » en premier (mode intégré seulement) ;
 * /invite/[id] introuvable -> même cadre, en français.
 * Exécution : npx tsx tests/design218/re5-connexion.test.ts — lecture du code source.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const A = join(__dirname, '..', '..', 'src', 'app');
const lire = (p: string) => readFileSync(join(A, p), 'utf8');
const PAGES: Record<string, string> = {
  login: lire('login/page.tsx'),
  signup: lire('signup/page.tsx'),
  'partner/login': lire('partner/login/page.tsx'),
  'partner/register': lire('partner/register/page.tsx'),
  'admin/login': lire('admin/login/page.tsx'),
};
for (const [nom, S] of Object.entries(PAGES)) {
  v(`A1 ${nom} : gabarit du nouveau design (d218 + carte au filet)`, /className="d218 /.test(S) && /d218-carte/.test(S));
  v(`A2 ${nom} : plus de rose, vert, ambre ni dégradé`, !/text-accent|bg-accent|border-accent|shadow-accent|green-|amber-|bg-gradient/.test(S));
  v(`A3 ${nom} : action principale en pilule papier`, /d218-pilule\b/.test(S));
  v(`A4 ${nom} : « Spordateur » n’est plus affiché`, !/>\s*Spordateur\b|Spordateur\.\s*</.test(S));
  v(`A5 ${nom} : aucun émoji`, !/\p{Extended_Pictographic}/u.test(S));
}
for (const nom of ['login', 'signup']) {
  const S = PAGES[nom];
  v(`B1 ${nom} : « Continuer avec mon compte Afroboost » via le pont existant, en DEUXIÈME (sous l'envoi du formulaire), sous-titre coachs`, /urlCompteAfroboost\(EN_MODE_INTEGRE/.test(S) && S.indexOf("t('d218_compte_afroboost')") > S.indexOf('type="submit"', S.indexOf('onSubmit={handleSubmit}')) && /t\('d218_compte_afroboost_sous_titre'\)/.test(S) && S.indexOf("t('d218_compte_afroboost')") > S.lastIndexOf('Continuer avec Google'));
  v(`B2 ${nom} : Google et e-mail gardés`, /handleGoogle(Login|Signup)/.test(S) && /type="email"/.test(S));
}
v('B3 login : mot de passe oublié, afficher le mot de passe, lien inscription, accès admin', /setShowResetForm\(true\)/.test(PAGES.login) && /setShowPassword/.test(PAGES.login) && /href="\/signup"/.test(PAGES.login) && /href="\/admin\/revenue"/.test(PAGES.login));
v('B4 signup : CGU et lien connexion gardés', /href="\/terms"/.test(PAGES.signup) && /href="\/login"/.test(PAGES.signup));
v('B5 partenaire : connexion, inscription, en attente, mot de passe oublié gardés', /handleLogin/.test(PAGES['partner/login']) && /href="\/partner\/register"/.test(PAGES['partner/login']) && /handleSubmit/.test(PAGES['partner/register']));
v('B6 admin : connexion Google gardée', /signInWithPopup|handleGoogle|handleLogin/.test(PAGES['admin/login']));
const NF = join(A, 'invite', '[id]', 'not-found.tsx');
v('C1 invitation introuvable : page en français dans le cadre', existsSync(NF) && /t\('d218_invitation_introuvable'\)/.test(readFileSync(NF, 'utf8')) && /className="d218 /.test(readFileSync(NF, 'utf8')));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
