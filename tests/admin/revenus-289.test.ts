/**
 * 289 — /admin/revenue : jamais NaN, jamais de crédits vendus négatifs, « — » quand le montant manque.
 * Lancer : firebase emulators:exec --project demo-spordate-289 --only firestore 'npx tsx tests/admin/revenus-289.test.ts'
 */
const PROJET = 'demo-spordate-289';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, query, where, orderBy, getDocs, doc, setDoc, Timestamp } from 'firebase/firestore';

let ecarts = 0;
const verifier = (nom: string, ok: boolean, detail = '') => { if (!ok) ecarts++; console.log(`  ${ok ? 'OK    ' : 'ÉCART '} ${nom}${detail ? ' — ' + detail : ''}`); };

(async () => {
  const lib = await import('../../src/lib/admin/revenus').catch(() => null);
  const page = readFileSync('src/app/admin/revenue/page.tsx', 'utf8');
  console.log('\n== page');
  verifier('la page passe par lib/admin/revenus (plus aucune somme directe de tx.amount)', /statsRevenus\(filtered\)/.test(page) && !/tx\.amount\s*\/|\+ tx\.amount/.test(page) && /formatMontant\(tx\)/.test(page) && /stats\.creditsVendus/.test(page));
  if (!lib) { verifier('lib/admin/revenus existe', false); console.log(`\nROUGE — ${ecarts} écart(s)`); process.exit(1); }

  console.log('\n== calculs (données de la forme réelle des écrivains)');
  const achat = { amount: 2500, creditsGranted: 10, status: 'succeeded' };              // webhook Stripe
  const achat2 = { amount: 1500, creditsGranted: 5, status: 'succeeded' };
  const chat = { amountChf: 5, creditsGranted: -5, status: 'succeeded' };                 // chat/unlock-direct
  const boost = { amountChf: 30, creditsGranted: -30, status: 'succeeded' };              // boost-credits
  const debit = { creditsGranted: -300, status: 'succeeded' };                            // credits/debit (ni amount ni amountChf)
  const s = lib.statsRevenus([achat, achat2, chat, boost, debit]);
  verifier('revenus = ventes seulement (2500 + 1500), jamais NaN', s.revenusCentimes === 4000 && Number.isFinite(s.revenusCentimes), JSON.stringify(s));
  verifier('panier moyen = revenus / ventes (2000), jamais NaN', s.panierMoyenCentimes === 2000);
  verifier('crédits vendus = crédits positifs seulement (15), jamais négatif', s.creditsVendus === 15 && s.creditsDepenses === 335);
  verifier('aucune transaction : 0, pas NaN', JSON.stringify(lib.statsRevenus([])) === JSON.stringify({ revenusCentimes: 0, ventes: 0, panierMoyenCentimes: 0, creditsVendus: 0, creditsDepenses: 0 }));
  verifier('seulement des dépenses (cas -315) : revenus 0, crédits vendus 0', (() => { const d = lib.statsRevenus([chat, boost, { creditsGranted: -280 }]); return d.revenusCentimes === 0 && d.panierMoyenCentimes === 0 && d.creditsVendus === 0; })());
  verifier('« — » quand le montant manque, montant sinon', lib.formatMontant(debit) === '—' && lib.formatMontant(chat) === '—' && lib.formatMontant(achat) === '25.00 CHF' && lib.montantCsv(debit) === '');
  verifier('amount d\'abord, amountChf seulement à défaut (jamais les deux)', lib.montantEncaisseCentimes({ amount: 2500, amountChf: 25 }) === 2500 && lib.montantEncaisseCentimes({ amountChf: 12.5, creditsGranted: 0 }) === 1250);
  verifier('valeurs illisibles ignorées (texte, NaN, null)', lib.statsRevenus([{ amount: '2500' }, { amount: NaN }, { amount: null }, achat]).revenusCentimes === 2500);

  console.log('\n== émulateur : la requête EXACTE de la page, compte admin');
  const env = await initializeTestEnvironment({ projectId: PROJET, firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'users', 'adm289'), { uid: 'adm289', role: 'admin', onboardingComplete: true });
    let i = 0;
    for (const t of [achat, achat2, chat, boost, debit]) await setDoc(doc(db, 'transactions', `t${++i}`), { ...t, userId: 'u1', createdAt: Timestamp.now() });
  });
  const db = env.authenticatedContext('adm289', { email: 'gestion@example.invalid' }).firestore();
  const lues = (await getDocs(query(collection(db, 'transactions'), where('status', '==', 'succeeded'), orderBy('createdAt', 'desc')))).docs.map((d) => d.data());
  const e = lib.statsRevenus(lues);
  verifier('5 transactions lues ; Revenus 40.00, Panier 20.00, Crédits vendus 15', lues.length === 5 && e.revenusCentimes === 4000 && e.panierMoyenCentimes === 2000 && e.creditsVendus === 15, JSON.stringify(e));
  await env.clearFirestore(); await env.cleanup();
  console.log(`\n${ecarts === 0 ? 'VERT' : 'ROUGE'} — ${ecarts} écart(s)`);
  process.exit(ecarts === 0 ? 0 : 1);
})().catch((err) => { console.error(err); process.exit(2); });
