/**
 * Spordateur V2 — Stripe webhook handlers (extraits de route.ts)
 *
 * Ce fichier sibling contient TOUTE la logique métier du webhook.
 * `route.ts` est un thin wrapper qui n'expose que POST/GET (contrainte Next.js).
 *
 * Phase 3 : ajout du dispatch sur metadata.mode='session' (handleSessionPayment).
 * Le mode 'package' (existant, défaut) reste strictement inchangé.
 */

import { computePricingTier, isSessionBookable } from '@/services/firestore';
import type { Session, PricingTierKind, SessionStatus } from '@/types/firestore';
// Phase B — processCommission extracté pour testabilité (commission paramétrable
// par user.commission.{creator|invite}.{mode,value}). Voir src/lib/referral/.
import { processCommission } from '@/lib/referral/processCommission';
import { parseServiceAccountKeyDefensive } from '@/lib/auth/verifyAuth';

// Lazy init — partagé entre tous les handlers
let _db: FirebaseFirestore.Firestore | null = null;
let _FV: typeof import('firebase-admin/firestore').FieldValue | null = null;

export async function initAdmin() {
  if (_db) return { db: _db, FV: _FV! };

  const { initializeApp, getApps, cert } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');

  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      initializeApp({ credential: cert(parseServiceAccountKeyDefensive(process.env.FIREBASE_SERVICE_ACCOUNT_KEY) as Parameters<typeof cert>[0]) });
    } else {
      initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'spordateur-claude' });
    }
  }

  _db = getFirestore();
  _FV = FieldValue;
  return { db: _db, FV: _FV };
}

const PACKAGES: Record<string, { credits: number }> = {
  '1_date': { credits: 1 },
  '3_dates': { credits: 3 },
  '10_dates': { credits: 10 },
  'partner_monthly': { credits: 0 },
};

// =============================================================
/** @internal — exporté aussi pour les tests (tests/sessions-checkout.test.ts). */
export async function handlePaymentSuccess(session: Record<string, unknown>, stripe: InstanceType<typeof import('stripe').default>) {
  const meta = (session.metadata || {}) as Record<string, string>;

  // Phase 3 : dispatch sur metadata.mode. Si 'session' → branche nouvelle (achat de session datée).
  // Sinon (défaut, rétrocompatible) → flow 'package' (achat de crédits / abonnement).
  if (meta.mode === 'session') {
    return handleSessionPayment(session, stripe);
  }

  // Phase 8 SC4 commit 4/6 : invite-accept flow
  // (B accepte invite A, paye sa part via Stripe checkout / mode='invite-accept')
  if (meta.mode === 'invite-accept') {
    return handleInviteAcceptPayment(session, stripe);
  }

  // Phase 9 SC2 commit 4/6 : invite-prepay flow
  // (A pré-paye sa part Split/Gift via Stripe Connect destination charge / mode='invite-prepay')
  if (meta.mode === 'invite-prepay') {
    return handleInvitePrepayPayment(session, stripe);
  }

  // Phase 9.5 c26 BUG DD — boost partner flow (metadata.type='boost' depuis
  // /api/boost-checkout). Création server-side du doc boosts/ pour éviter
  // que le client ne forge un sessionId factice et active un boost gratuit.
  if (meta.type === 'boost') {
    return handleBoostPayment(session);
  }

  const { db, FV } = await initAdmin();
  const userId = meta.userId;
  const packageId = meta.packageId || '';
  const creditsToGrant = parseInt(meta.creditsToGrant || '0');
  const matchId = meta.matchId || '';
  const referralCode = meta.referralCode || '';
  const amountTotal = (session.amount_total as number) || 0;
  const sessionId = session.id as string;

  if (!userId) {
    await logErr(db, FV, 'Paiement sans userId', sessionId);
    return;
  }

  // Idempotency
  const existing = await db.collection('transactions').where('stripeSessionId', '==', sessionId).limit(1).get();
  if (!existing.empty) return;

  // Detect payment method
  let pm = 'card';
  const pmTypes = session.payment_method_types as string[] | undefined;
  if (pmTypes?.includes('twint')) {
    try {
      const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
      if (pi.payment_method_types?.includes('twint')) pm = 'twint';
    } catch { /* ok */ }
  }

  const batch = db.batch();

  // 1. Transaction
  const txRef = db.collection('transactions').doc();
  batch.set(txRef, {
    transactionId: txRef.id, stripeSessionId: sessionId,
    stripePaymentIntentId: session.payment_intent || '',
    userId, type: packageId === 'partner_monthly' ? 'partner_subscription' : 'credit_purchase',
    amount: amountTotal, currency: 'CHF', paymentMethod: pm, status: 'succeeded',
    metadata: meta, package: packageId, creditsGranted: creditsToGrant,
    createdAt: FV.serverTimestamp(), completedAt: FV.serverTimestamp(),
  });

  // 2. Credits
  if (creditsToGrant > 0) {
    const userRef = db.collection('users').doc(userId);
    batch.update(userRef, { credits: FV.increment(creditsToGrant), updatedAt: FV.serverTimestamp() });

    const snap = await userRef.get();
    const cur = snap.exists ? (snap.data()?.credits || 0) : 0;
    const creditRef = db.collection('credits').doc();
    batch.set(creditRef, {
      creditId: creditRef.id, userId, type: 'purchase', amount: creditsToGrant,
      balance: cur + creditsToGrant,
      description: `Achat ${PACKAGES[packageId]?.credits || creditsToGrant} date(s)`,
      relatedId: txRef.id, createdAt: FV.serverTimestamp(),
    });
  }

  // 3. Unlock chat
  if (matchId) {
    batch.update(db.collection('matches').doc(matchId), { chatUnlocked: true });
    const msgRef = db.collection('chats').doc(matchId).collection('messages').doc();
    batch.set(msgRef, {
      messageId: msgRef.id, senderId: 'system',
      text: 'Le chat est débloqué ! Planifiez votre Sport Date',
      type: 'system', readBy: [], createdAt: FV.serverTimestamp(),
    });
  }

  // 4. Analytics
  batch.set(db.collection('analytics').doc('global'), {
    totalRevenue: FV.increment(amountTotal / 100), lastUpdated: FV.serverTimestamp(),
  }, { merge: true });

  const today = new Date().toISOString().split('T')[0];
  batch.set(db.collection('analytics').doc(`daily_${today}`), {
    date: today, revenue: FV.increment(amountTotal / 100),
    creditsPurchased: FV.increment(creditsToGrant),
    [`byPaymentMethod.${pm}`]: FV.increment(amountTotal / 100),
  }, { merge: true });

  // 5. Activate Premium if applicable
  const isPremium = meta.isPremium === 'true';
  if (isPremium) {
    const userRef = db.collection('users').doc(userId);
    // BUG #93 — Premium one_time (24h, 1 semaine) : on calcule un
    // `premiumExpiresAt` Timestamp = now + durationHours. Le client lit ce
    // champ pour décider si isPremium est encore valide (au-delà, on traite
    // l'utilisateur comme free même si `isPremium===true` dans la DB ; un
    // cron nightly peut purger les flags expirés mais ce n'est pas critique
    // tant que la lecture côté UI vérifie expiresAt).
    // Pour les subscriptions (mois/an) : pas de durationHours → pas
    // d'expiresAt explicite, Stripe push customer.subscription.deleted quand
    // l'abonnement est résilié.
    const durationHours = parseInt(meta.premiumDurationHours || '0', 10);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const premiumPayload: Record<string, any> = {
      isPremium: true,
      premiumPackage: packageId,
      premiumStartedAt: FV.serverTimestamp(),
      updatedAt: FV.serverTimestamp(),
    };
    if (Number.isFinite(durationHours) && durationHours > 0) {
      const { Timestamp } = await import('firebase-admin/firestore');
      premiumPayload.premiumExpiresAt = Timestamp.fromMillis(
        Date.now() + durationHours * 60 * 60 * 1000,
      );
    }
    batch.update(userRef, premiumPayload);
  }

  // 5b. Activate Partner subscription if applicable
  // 287 — la fiche est TOUJOURS celle du compte qui a payé (trouverFichePartenaire(meta.userId) : partner-<uid>,
  // <uid>, ou adresse Firebase Auth VÉRIFIÉE), jamais un partnerId fourni par le navigateur. Le partnerId des
  // metadata (posé par le serveur au checkout) n'est qu'une vérification de cohérence. L'abonnement Stripe est
  // enregistré sur la fiche : l'annulation n'agit que sur CET abonnement.
  // Une erreur de recherche REMONTE (le webhook répond 5xx, Stripe réessaie) ; une fiche introuvable est tracée.
  if (packageId === 'partner_monthly' && userId) {
    const { trouverFichePartenaire, emailDuCompteOuAucun } = await import('@/lib/partner/acces');
    const fiche = await trouverFichePartenaire(db, userId, emailDuCompteOuAucun);
    if (!fiche?.docId) {
      await logErr(db, FV, `[287] partner_monthly payé sans fiche partenaire rattachée (userId=${userId})`, userId);
    } else if (meta.partnerId && meta.partnerId !== String(fiche.docId)) {
      await logErr(db, FV, `[287] partner_monthly : metadata.partnerId=${meta.partnerId} ≠ fiche du payeur ${fiche.docId} — aucune activation`, userId);
    } else {
      const abonnement = typeof session.subscription === 'string' ? session.subscription : '';
      batch.update(db.collection('partners').doc(String(fiche.docId)), {
        subscriptionStatus: 'active',
        subscriptionEnd: null,
        ...(abonnement ? { stripeSubscriptionId: abonnement } : {}),
        updatedAt: FV.serverTimestamp(),
      });
    }
  }

  // 6. Notification
  const nRef = db.collection('notifications').doc();
  const notifBody = isPremium
    ? 'Votre abonnement Premium est activé ! Profitez du matching illimité.'
    : `${creditsToGrant} crédit(s) ajouté(s)`;
  batch.set(nRef, {
    notificationId: nRef.id, userId, type: 'payment',
    title: isPremium ? 'Premium activé !' : 'Paiement confirmé',
    body: notifBody,
    data: { transactionId: txRef.id, packageId }, isRead: false,
    createdAt: FV.serverTimestamp(),
  });

  await batch.commit();

  // 7. Affiliation (Phase B — params commission via user.commission)
  if (referralCode) {
    try {
      await processCommission({ db, FV, payerUserId: userId, amount: amountTotal, code: referralCode });
    } catch (e) {
      await logErr(db, FV, `Erreur affiliation: ${e}`, sessionId);
    }
  }
}

// =============================================================
// Phase 3 — Branche 'session' : achat direct d'une session datée
// =============================================================

/** Formate un Timestamp Firestore en string FR : "12 juin à 17:00". Pour la notif post-paiement. */
function formatNotifDate(ts: { toDate: () => Date } | { toMillis: () => number }): string {
  const d = 'toDate' in ts ? ts.toDate() : new Date(ts.toMillis());
  const day = d.getDate();
  const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const month = months[d.getMonth()];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} à ${hh}:${mm}`;
}

/**
 * Branche 'session' du webhook Stripe : traitement d'un paiement de session datée.
 * Cf. plan Phase 3 section B pour le détail du flow + idempotency #1 (transactions.stripeSessionId).
 */
async function handleSessionPayment(
  stripeCheckout: Record<string, unknown>,
  stripe: InstanceType<typeof import('stripe').default>,
): Promise<void> {
  const { db, FV } = await initAdmin();
  const meta = (stripeCheckout.metadata || {}) as Record<string, string>;

  const sessionId = meta.sessionId;
  const userId = meta.userId;
  const matchId = meta.matchId || '';
  const referralCode = meta.referralCode || '';
  const tierFromMeta = (meta.tier as PricingTierKind) || 'early';
  const amountFromMeta = parseInt(meta.amount || '0');
  const bundleCredits = parseInt(meta.bundleCredits || '50');
  // Phase 9.5 c45+c47 — seats (Duo) + inviteeUid (match Tinder invitation).
  const seats = Math.max(1, parseInt(meta.seats || '1'));
  const isDuoTicket = meta.isDuoTicket === 'true';
  const inviteeUid = meta.inviteeUid || '';
  const stripeSessionId = stripeCheckout.id as string;
  const paymentIntentId = (stripeCheckout.payment_intent as string) || '';
  const amountTotal = (stripeCheckout.amount_total as number) || 0;

  if (!userId || !sessionId) {
    await logErr(db, FV, 'Paiement session sans userId/sessionId', stripeSessionId);
    return;
  }

  // 1. Idempotency #1 — transaction stripeSessionId déjà créée ?
  const existingTx = await db.collection('transactions').where('stripeSessionId', '==', stripeSessionId).limit(1).get();
  if (!existingTx.empty) return;

  // 2. Detect payment method
  let pm = 'card';
  const pmTypes = stripeCheckout.payment_method_types as string[] | undefined;
  if (pmTypes?.includes('twint') && paymentIntentId) {
    try {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      if (pi.payment_method_types?.includes('twint')) pm = 'twint';
    } catch { /* ok */ }
  }

  // 3. Transaction atomique
  let bookingIdResult = '';
  let inviteeBookingIdResult = '';
  let sessionTitleForNotif = '';
  let sessionStartAtForNotif: { toDate: () => Date } | null = null;
  try {
    await db.runTransaction(async (tx) => {
      const sessionRef = db.collection('sessions').doc(sessionId);
      const sessionSnap = await tx.get(sessionRef);
      if (!sessionSnap.exists) throw new Error(`Session ${sessionId} introuvable`);
      const session = sessionSnap.data() as unknown as Session;

      // Phase 9.5 c29a CH3 — filet de sécurité : si pricingTiers vide, refuser
      // de finaliser le payment (jamais grant 0 CHF silencieux). Devrait être
      // impossible après migration CH2, mais on garde le guard.
      if (!session.pricingTiers || session.pricingTiers.length === 0) {
        throw new Error(
          `[handleSessionPayment] Session ${sessionId} has empty pricingTiers — refusing payment finalization`,
        );
      }

      // 3a. Verify bookable
      if (!isSessionBookable(session, new Date())) {
        throw new Error(
          `Session non réservable (status=${session.status}, ${session.currentParticipants}/${session.maxParticipants})`,
        );
      }

      // 3c. Re-compute tier defensive
      const computed = computePricingTier(session, new Date());
      if (computed.tier !== tierFromMeta || computed.price !== amountFromMeta) {
        console.warn(
          `[handleSessionPayment] Tier mismatch: meta=(${tierFromMeta}, ${amountFromMeta}) computed=(${computed.tier}, ${computed.price}). Using meta values.`,
        );
      }

      // 3d. Create booking (place inviteur)
      const bookingRef = db.collection('bookings').doc();
      bookingIdResult = bookingRef.id;
      tx.set(bookingRef, {
        bookingId: bookingRef.id,
        userId, userName: '', matchId,
        activityId: session.activityId, partnerId: session.partnerId, sport: session.sport,
        ticketType: isDuoTicket ? 'duo' : 'solo', sessionDate: session.startAt,
        status: 'confirmed', transactionId: '',
        amount: amountTotal, currency: 'CHF', creditsUsed: 0,
        sessionId, paymentIntentId, tier: tierFromMeta,
        createdAt: FV.serverTimestamp(), updatedAt: FV.serverTimestamp(),
      });

      // Phase 9.5 c47 BUG B — Duo invitee : create 2e booking pour l'invité
      // dans la même TX. invitee = match Tinder sélectionné côté discovery,
      // payé 0 CHF (couvert par inviteur via Duo). Notif post-commit.
      if (isDuoTicket && inviteeUid) {
        const inviteeBookingRef = db.collection('bookings').doc();
        inviteeBookingIdResult = inviteeBookingRef.id;
        tx.set(inviteeBookingRef, {
          bookingId: inviteeBookingRef.id,
          userId: inviteeUid, userName: '', matchId,
          activityId: session.activityId, partnerId: session.partnerId, sport: session.sport,
          ticketType: 'solo', sessionDate: session.startAt,
          status: 'confirmed', transactionId: '',
          amount: 0, currency: 'CHF', creditsUsed: 0,
          sessionId,
          paymentIntentId: `stripe-invite-${paymentIntentId}-${inviteeBookingRef.id}`,
          tier: tierFromMeta, invitedBy: userId, paymentMethod: 'duo-invite',
          createdAt: FV.serverTimestamp(), updatedAt: FV.serverTimestamp(),
        });
      }

      // 3e. Increment session.currentParticipants (par seats Duo) + recompute tier/price/status
      const newParticipants = session.currentParticipants + seats;
      const { tier: newTier, price: newPrice } = computePricingTier(session, new Date(), newParticipants);
      const newStatus: SessionStatus = newParticipants >= session.maxParticipants ? 'full' : 'open';
      tx.update(sessionRef, {
        currentParticipants: newParticipants,
        currentTier: newTier,
        currentPrice: newPrice,
        status: newStatus,
        updatedAt: FV.serverTimestamp(),
      });


      // 3f. Match chat unlock
      if (matchId) {
        tx.update(db.collection('matches').doc(matchId), {
          chatUnlocked: true,
          sessionId,
        });
      }

      // 3g. Grant chatCreditsBundle au user
      tx.update(db.collection('users').doc(userId), {
        credits: FV.increment(bundleCredits),
        updatedAt: FV.serverTimestamp(),
      });
      const creditRef = db.collection('credits').doc();
      tx.set(creditRef, {
        creditId: creditRef.id, userId,
        type: 'purchase', amount: bundleCredits,
        balance: 0,
        description: `Bundle chat : ${session.title}`,
        relatedId: bookingRef.id,
        createdAt: FV.serverTimestamp(),
      });

      // 3h. Create transaction doc
      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        transactionId: txRef.id, stripeSessionId,
        stripePaymentIntentId: paymentIntentId,
        userId, type: 'session_purchase',
        amount: amountTotal, currency: 'CHF', paymentMethod: pm,
        status: 'succeeded', metadata: meta,
        package: '', creditsGranted: bundleCredits,
        sessionId, bookingId: bookingRef.id,
        createdAt: FV.serverTimestamp(), completedAt: FV.serverTimestamp(),
      });

      // Capture pour la notif post-commit
      sessionTitleForNotif = session.title;
      sessionStartAtForNotif = session.startAt as unknown as { toDate: () => Date };
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await logErr(db, FV, `[handleSessionPayment] ${errMsg}`, stripeSessionId);
    try {
      const nRef = db.collection('notifications').doc();
      await nRef.set({
        notificationId: nRef.id, userId, type: 'payment',
        title: 'Réservation impossible',
        body: 'Cette session était déjà pleine au moment du paiement. Vous serez remboursé sous 48h.',
        data: { stripeSessionId, sessionId }, isRead: false,
        createdAt: FV.serverTimestamp(),
      });
    } catch { /* notif best effort */ }
    return;
  }

  // 4. Post-commit (best effort)
  try {
    const dateStr = sessionStartAtForNotif ? formatNotifDate(sessionStartAtForNotif) : '';
    const nRef = db.collection('notifications').doc();
    await nRef.set({
      notificationId: nRef.id, userId, type: 'booking',
      title: 'Réservation confirmée',
      body: `🎉 ${sessionTitleForNotif}${dateStr ? ` le ${dateStr}` : ''}. Tu as reçu ${bundleCredits} crédits chat pour échanger avec les autres participants pendant et après l'activité. À bientôt !`,
      data: { sessionId, bookingId: bookingIdResult }, isRead: false,
      createdAt: FV.serverTimestamp(),
    });
  } catch { /* silent */ }

  // Phase 3 push — notif FCM "Nouvelle vente" au partner (fire-and-forget,
  // best-effort, ne bloque pas le webhook). meta.partnerId == session.partnerId
  // == uid du partner (convention post-c33) → notifyUser lit users/{uid}.fcmToken.
  // No-op silencieux si le partner n'a pas activé push (ou legacy partnerId≠uid).
  if (meta.partnerId && amountTotal > 0) {
    try {
      const { notifyUser } = await import('@/lib/notifications/notifyUser');
      let buyerName = 'Quelqu’un';
      try {
        const buyerSnap = await db.collection('users').doc(userId).get();
        if (buyerSnap.exists) buyerName = (buyerSnap.data()?.displayName as string | undefined) || buyerName;
      } catch { /* ignore */ }
      void notifyUser({
        uid: meta.partnerId,
        messageKey: 'partner_sale',
        params: { buyerName, activityTitle: sessionTitleForNotif || 'ton activité', amount: (amountTotal / 100).toFixed(2) },
        clickUrl: '/partner/dashboard',
        data: { type: 'partner_sale', sessionId, bookingId: bookingIdResult },
      }).catch(() => {});
    } catch (err) {
      console.warn('[handleSessionPayment] partner_sale push failed (non-bloquant)', err);
    }
  }

  // Phase 9.5 c47 BUG B — Notification 'duo-invitation' à l'invité (post-commit).
  // L'invitee voit le badge cloche + entrée dans /notifications → click → /sessions/{id}.
  if (isDuoTicket && inviteeUid && inviteeBookingIdResult) {
    try {
      const dateStr = sessionStartAtForNotif ? formatNotifDate(sessionStartAtForNotif) : '';
      // Récupère le displayName de l'inviteur pour personnaliser
      let inviterName = 'Quelqu’un';
      try {
        const inviterSnap = await db.collection('users').doc(userId).get();
        const inviterData = inviterSnap.exists ? inviterSnap.data() : null;
        if (inviterData?.displayName) inviterName = inviterData.displayName as string;
      } catch { /* ignore */ }
      const nRef = db.collection('notifications').doc();
      await nRef.set({
        notificationId: nRef.id,
        userId: inviteeUid,
        type: 'duo-invitation',
        title: `🎁 ${inviterName} t'a invité(e) !`,
        body: `Séance ${sessionTitleForNotif}${dateStr ? ` le ${dateStr}` : ''} — ta place est réservée ✨`,
        data: { sessionId, bookingId: inviteeBookingIdResult, senderUid: userId, matchId },
        isRead: false,
        createdAt: FV.serverTimestamp(),
      });
    } catch { /* silent */ }
  }

  try {
    await db.collection('analytics').doc('global').set({
      totalRevenue: FV.increment(amountTotal / 100),
      totalBookings: FV.increment(1),
      lastUpdated: FV.serverTimestamp(),
    }, { merge: true });

    const today = new Date().toISOString().split('T')[0];
    await db.collection('analytics').doc(`daily_${today}`).set({
      date: today,
      revenue: FV.increment(amountTotal / 100),
      bookings: FV.increment(1),
      [`byPaymentMethod.${pm}`]: FV.increment(amountTotal / 100),
    }, { merge: true });
  } catch { /* silent */ }

  // Fix #144 — Mode in-house wallet : crédit du solde partner.
  // Tous les paiements arrivent sur le compte plateforme Spordateur.
  // On crédite ici partner.balance avec (amountTotal - applicationFeeAmount).
  // Le partner peut demander un virement via /partner/wallet → l'admin exécute
  // manuellement le SEPA depuis sa banque (workflow temporaire le temps que
  // Stripe Connect KYC soit validé).
  const partnerId = meta.partnerId || '';
  const applicationFeeAmount = parseInt(meta.applicationFeeAmount || '0');
  if (partnerId && amountTotal > 0) {
    try {
      const partnerNetCents = Math.max(0, amountTotal - applicationFeeAmount);
      const { findPartnerDoc } = await import('@/lib/partner/findPartnerDoc');
      const partnerDocId = await findPartnerDoc(db, partnerId);
      if (partnerDocId) {
        // 287 — revenus PRIVÉS : partners/{id}/prive/revenus (le document public est lisible par tous).
        // Cumuls additionnés à la lecture avec l'ancien champ public tant que la migration n'a pas tourné.
        const { refRevenusPartner } = await import('@/lib/prive/serveur');
        await refRevenusPartner(db, partnerDocId).set({
          balance: FV.increment(partnerNetCents),
          totalRevenue: FV.increment(amountTotal),
          commissionPaid: FV.increment(applicationFeeAmount),
          lastSaleAt: FV.serverTimestamp(),
        }, { merge: true });

        // Audit log pour la transparence partner & admin
        const wtRef = db.collection('walletTransactions').doc();
        await wtRef.set({
          walletTransactionId: wtRef.id,
          partnerId: partnerDocId,
          type: 'sale_credit',
          amountCents: partnerNetCents,
          grossAmountCents: amountTotal,
          commissionCents: applicationFeeAmount,
          currency: 'CHF',
          stripeSessionId,
          stripePaymentIntentId: paymentIntentId,
          sessionId,
          bookingId: bookingIdResult,
          userId,
          paymentMethod: pm,
          createdAt: FV.serverTimestamp(),
        });
      } else {
        await logErr(db, FV, `[in-house wallet] partner doc introuvable pour partnerId=${partnerId}`, stripeSessionId);
      }
    } catch (walletErr) {
      const m = walletErr instanceof Error ? walletErr.message : String(walletErr);
      await logErr(db, FV, `[in-house wallet] crédit partner échoué: ${m}`, stripeSessionId);
    }
  }

  if (referralCode) {
    try {
      await processCommission({ db, FV, payerUserId: userId, amount: amountTotal, code: referralCode });
    } catch (e) {
      await logErr(db, FV, `Erreur affiliation session: ${e}`, stripeSessionId);
    }
  }

  // BUG #36 C4 — Mode Duo activity_invite : créer le message chat post-bookings.
  // Marker activityInviteMatchId présent → sender a payé pour 2 places via le
  // flow /api/chat/send-duo-invite. On crée le message activity_invite avec
  // inviteMode='duo' + sponsorPaidAt=now + inviteStatus='pending'. Le receiver
  // verra la carte dans le chat avec badge "Ton ami a payé pour toi 💝".
  const activityInviteMatchId = meta.activityInviteMatchId || '';
  if (activityInviteMatchId && isDuoTicket && inviteeUid) {
    try {
      const activityIdFromMeta = meta.activityId || '';
      const invite: Record<string, unknown> = {
        activityId: activityIdFromMeta,
        inviteMode: 'duo',
        activityTitle: meta.activityInviteActivityTitle || '',
      };
      if (meta.activityInviteActivityCity) invite.activityCity = meta.activityInviteActivityCity;
      if (meta.activityInviteActivitySport) invite.activitySport = meta.activityInviteActivitySport;
      if (meta.activityInviteActivityImageUrl) invite.activityImageUrl = meta.activityInviteActivityImageUrl;
      invite.nextSessionId = sessionId;
      if (sessionStartAtForNotif) invite.nextSessionAt = sessionStartAtForNotif;

      // Anti-doublon : check existing pending invite sender+activityId
      const existingSnap = await db
        .collection('chats').doc(activityInviteMatchId)
        .collection('messages')
        .where('type', '==', 'activity_invite')
        .where('senderId', '==', userId)
        .where('invite.activityId', '==', activityIdFromMeta)
        .where('inviteStatus', '==', 'pending')
        .limit(1)
        .get();

      const messagesRef = db.collection('chats').doc(activityInviteMatchId).collection('messages');
      let inviteMessageId: string;
      if (!existingSnap.empty) {
        // Update existant
        const existing = existingSnap.docs[0];
        await existing.ref.set({
          messageId: existing.id,
          senderId: userId,
          text: '',
          type: 'activity_invite',
          readBy: [userId],
          invite,
          inviteStatus: 'pending',
          sponsorPaidAt: FV.serverTimestamp(),
          createdAt: existing.data().createdAt ?? FV.serverTimestamp(),
        });
        inviteMessageId = existing.id;
      } else {
        const docRef = await messagesRef.add({
          senderId: userId,
          text: '',
          type: 'activity_invite',
          readBy: [userId],
          invite,
          inviteStatus: 'pending',
          sponsorPaidAt: FV.serverTimestamp(),
          createdAt: FV.serverTimestamp(),
        });
        await docRef.update({ messageId: docRef.id });
        inviteMessageId = docRef.id;
      }

      // Notification receiver : "Quelqu'un a payé pour toi"
      try {
        const inviteNotifRef = db.collection('notifications').doc();
        await inviteNotifRef.set({
          notificationId: inviteNotifRef.id,
          userId: inviteeUid,
          type: 'activity_invite',
          title: 'Nouvelle invitation (Duo) 💝',
          body: `Quelqu'un a payé pour t'inviter à ${meta.activityInviteActivityTitle || 'une activité'}`,
          data: {
            matchId: activityInviteMatchId,
            messageId: inviteMessageId,
            activityId: activityIdFromMeta,
            clickUrl: `/chat?match=${activityInviteMatchId}`,
          },
          isRead: false,
          createdAt: FV.serverTimestamp(),
        });
      } catch { /* best-effort */ }

      // Phase 2 push — notif FCM "invitation reçue" au destinataire (duo payé,
      // fire-and-forget, best-effort). senderName = displayName de l'inviteur.
      try {
        const { notifyUser } = await import('@/lib/notifications/notifyUser');
        let inviterName = 'Quelqu’un';
        try {
          const inviterSnap = await db.collection('users').doc(userId).get();
          if (inviterSnap.exists) {
            inviterName = (inviterSnap.data()?.displayName as string | undefined) || inviterName;
          }
        } catch { /* ignore */ }
        void notifyUser({
          uid: inviteeUid,
          messageKey: 'activity_invite_received',
          params: { senderName: inviterName, activityTitle: meta.activityInviteActivityTitle || 'une activité' },
          clickUrl: `/chat?match=${activityInviteMatchId}`,
          data: { type: 'invite', matchId: activityInviteMatchId, messageId: inviteMessageId },
        }).catch(() => {});
      } catch (err) {
        console.warn('[handler duo-invite] push notify failed (non-bloquant)', err);
      }
    } catch (e) {
      await logErr(db, FV, `Erreur create activity_invite message duo: ${e}`, stripeSessionId);
    }
  }
}

// =============================================================
/**
 * Phase 8 SC4 commit 4/6 — handleInviteAcceptPayment.
 *
 * Webhook Stripe consume metadata.mode='invite-accept' (route /api/checkout SC4 c3/6) :
 * 1. Idempotency : transactions stripeSessionId déjà créée ? skip
 * 2. Read invite via Admin SDK + verify status='pending' (idempotency replay-safe)
 * 3. runTransaction atomique :
 *    - Verify session bookable
 *    - Recompute tier defensive
 *    - Create Booking (userId=metadata.toUserId)
 *    - Increment session.currentParticipants
 *    - Match chat unlock if matchId
 *    - Grant bundleCredits to toUserId
 *    - Update invite : status='accepted', acceptedAt=now
 *    - Create transaction record
 * 4. Post-commit : createNotification fromUserId 'invite_accepted' (best-effort)
 *
 * @internal — exporté aussi pour les tests (tests/invites/email-webhook.test.ts).
 */
async function handleInviteAcceptPayment(
  stripeCheckout: Record<string, unknown>,
  stripe: InstanceType<typeof import('stripe').default>,
): Promise<void> {
  const { db, FV } = await initAdmin();
  const meta = (stripeCheckout.metadata || {}) as Record<string, string>;

  const inviteId = meta.inviteId;
  const toUserId = meta.toUserId;
  const fromUserId = meta.fromUserId;
  const sessionId = meta.sessionId;
  const activityId = meta.activityId;
  const partnerIdFromMeta = meta.partnerId || '';
  const tierFromMeta = (meta.tier as PricingTierKind) || 'early';
  const amountFromMeta = parseInt(meta.amount || '0');
  const bundleCredits = parseInt(meta.bundleCredits || '50');
  // Fix #144 (extension) — applicationFeeAmount transporté via metadata pour
  // permettre au webhook de calculer partner.balance += (amountTotal - fee).
  const applicationFeeAmountFromMeta = parseInt(meta.applicationFeeAmount || '0');
  const stripeSessionId = stripeCheckout.id as string;
  const paymentIntentId = (stripeCheckout.payment_intent as string) || '';
  const amountTotal = (stripeCheckout.amount_total as number) || 0;

  if (!inviteId || !toUserId || !fromUserId || !sessionId) {
    await logErr(db, FV, 'Webhook invite-accept sans inviteId/toUserId/fromUserId/sessionId', stripeSessionId);
    return;
  }

  // 1. Idempotency #1 — transaction stripeSessionId déjà créée ?
  const existingTx = await db.collection('transactions').where('stripeSessionId', '==', stripeSessionId).limit(1).get();
  if (!existingTx.empty) return;

  // 2. Idempotency #2 — invite déjà accepté/refusé/expiré (replay-safe)
  const inviteRef = db.collection('invites').doc(inviteId);
  const inviteSnap = await inviteRef.get();
  if (!inviteSnap.exists) {
    await logErr(db, FV, `Invite ${inviteId} introuvable webhook invite-accept`, stripeSessionId);
    return;
  }
  const inviteData = inviteSnap.data() as Record<string, unknown>;
  if (inviteData.status !== 'pending') {
    console.warn(`[handleInviteAcceptPayment] invite ${inviteId} status='${inviteData.status}' ≠ 'pending' (replay/race)`);
    return;
  }

  // 3. Detect payment method
  let pm = 'card';
  const pmTypes = stripeCheckout.payment_method_types as string[] | undefined;
  if (pmTypes?.includes('twint') && paymentIntentId) {
    try {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      if (pi.payment_method_types?.includes('twint')) pm = 'twint';
    } catch { /* ok */ }
  }

  // 4. Transaction atomique (cohérent handleSessionPayment SC1)
  let bookingIdResult = '';
  let sessionTitleForNotif = '';
  let sessionStartAtForNotif: { toDate: () => Date } | null = null;
  try {
    await db.runTransaction(async (tx) => {
      const sessionRef = db.collection('sessions').doc(sessionId);
      const sessionSnap = await tx.get(sessionRef);
      if (!sessionSnap.exists) throw new Error(`Session ${sessionId} introuvable`);
      const session = sessionSnap.data() as unknown as Session;

      if (!isSessionBookable(session, new Date())) {
        throw new Error(
          `Session non réservable (status=${session.status}, ${session.currentParticipants}/${session.maxParticipants})`,
        );
      }

      const computed = computePricingTier(session, new Date());
      if (computed.tier !== tierFromMeta || computed.price !== amountFromMeta) {
        console.warn(
          `[handleInviteAcceptPayment] Tier mismatch: meta=(${tierFromMeta}, ${amountFromMeta}) computed=(${computed.tier}, ${computed.price}). Using meta.`,
        );
      }

      // Re-verify invite still pending (intra-transaction guarantee)
      const inviteSnapTx = await tx.get(inviteRef);
      if (!inviteSnapTx.exists || inviteSnapTx.data()?.status !== 'pending') {
        throw new Error(`Invite ${inviteId} not pending in transaction (race)`);
      }

      // Phase 9 SC2 c4/6 — denorm paidByUserId (Q2=C) :
      //   - 'split' : paidByUserId === toUserId (B paye sa part, A's prepay séparé)
      //   - 'individual' (Phase 8 SC4 legacy) : paidByUserId === toUserId (B paye sa booking)
      const inviteMode = (inviteData.mode as string) || 'individual';
      const paidByUserId = toUserId; // both 'individual' + 'split' → B pays his Booking

      // Create booking
      const bookingRef = db.collection('bookings').doc();
      bookingIdResult = bookingRef.id;
      tx.set(bookingRef, {
        bookingId: bookingRef.id,
        userId: toUserId, userName: '',
        matchId: '',
        activityId, partnerId: session.partnerId, sport: session.sport,
        ticketType: 'solo', sessionDate: session.startAt,
        status: 'confirmed', transactionId: '',
        amount: amountTotal, currency: 'CHF', creditsUsed: 0,
        sessionId, paymentIntentId, tier: tierFromMeta,
        paidByUserId, // Phase 9 SC2 c4/6 — denorm Q2=C
        createdAt: FV.serverTimestamp(), updatedAt: FV.serverTimestamp(),
      });

      // Increment session participants + recompute tier/price/status
      const newParticipants = session.currentParticipants + 1;
      const { tier: newTier, price: newPrice } = computePricingTier(session, new Date(), newParticipants);
      const newStatus: SessionStatus = newParticipants >= session.maxParticipants ? 'full' : 'open';
      tx.update(sessionRef, {
        currentParticipants: newParticipants,
        currentTier: newTier,
        currentPrice: newPrice,
        status: newStatus,
        updatedAt: FV.serverTimestamp(),
      });

      // Grant chatCreditsBundle au toUserId
      tx.update(db.collection('users').doc(toUserId), {
        credits: FV.increment(bundleCredits),
        updatedAt: FV.serverTimestamp(),
      });
      const creditRef = db.collection('credits').doc();
      tx.set(creditRef, {
        creditId: creditRef.id, userId: toUserId,
        type: 'purchase', amount: bundleCredits,
        balance: 0,
        description: `Bundle chat (invite acceptée) : ${session.title}`,
        relatedId: bookingRef.id,
        createdAt: FV.serverTimestamp(),
      });

      // Update invite : status='accepted', acceptedAt
      tx.update(inviteRef, {
        status: 'accepted',
        acceptedAt: FV.serverTimestamp(),
      });

      // Phase 9 SC2 c4/6 — Transaction type variant selon mode invite
      const txType =
        inviteMode === 'split' ? 'invite_accept_split' : 'invite_accept_purchase';

      // Transaction record
      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        transactionId: txRef.id, stripeSessionId,
        stripePaymentIntentId: paymentIntentId,
        userId: toUserId, type: txType,
        amount: amountTotal, currency: 'CHF', paymentMethod: pm,
        status: 'succeeded', metadata: meta,
        package: '', creditsGranted: bundleCredits,
        sessionId, bookingId: bookingRef.id, inviteId,
        createdAt: FV.serverTimestamp(), completedAt: FV.serverTimestamp(),
      });

      sessionTitleForNotif = session.title;
      sessionStartAtForNotif = session.startAt as unknown as { toDate: () => Date };
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await logErr(db, FV, `[handleInviteAcceptPayment] ${errMsg}`, stripeSessionId);
    return;
  }

  // 5. Post-commit : notif fromUserId (best-effort)
  try {
    const dateStr = sessionStartAtForNotif ? formatNotifDate(sessionStartAtForNotif) : '';
    const nRef = db.collection('notifications').doc();
    await nRef.set({
      notificationId: nRef.id, userId: fromUserId, type: 'invite_accepted',
      title: 'Invitation acceptée !',
      body: `${sessionTitleForNotif}${dateStr ? ` le ${dateStr}` : ''} — votre invitation a été acceptée.`,
      data: { inviteId, toUserId, sessionId, bookingId: bookingIdResult },
      isRead: false,
      createdAt: FV.serverTimestamp(),
    });
  } catch { /* silent */ }

  // 6. Notif toUserId (booking confirmed)
  try {
    const dateStr = sessionStartAtForNotif ? formatNotifDate(sessionStartAtForNotif) : '';
    const nRef = db.collection('notifications').doc();
    await nRef.set({
      notificationId: nRef.id, userId: toUserId, type: 'booking',
      title: 'Réservation confirmée',
      body: `🎉 ${sessionTitleForNotif}${dateStr ? ` le ${dateStr}` : ''}. ${bundleCredits} crédits chat ajoutés.`,
      data: { sessionId, bookingId: bookingIdResult, inviteId },
      isRead: false,
      createdAt: FV.serverTimestamp(),
    });
  } catch { /* silent */ }

  // Fix #144 (extension) — Mode in-house wallet : crédit partner.balance pour
  // la part B (Split) ou pour le paiement complet (Individual). Pas de
  // Stripe Connect transfer : tout reste sur le compte plateforme et on
  // crédite le wallet Firestore que Bassi vire ensuite manuellement.
  if (partnerIdFromMeta && amountTotal > 0) {
    try {
      const partnerNetCents = Math.max(0, amountTotal - applicationFeeAmountFromMeta);
      const { findPartnerDoc } = await import('@/lib/partner/findPartnerDoc');
      const partnerDocId = await findPartnerDoc(db, partnerIdFromMeta);
      if (partnerDocId) {
        // 287 — revenus PRIVÉS : partners/{id}/prive/revenus (le document public est lisible par tous).
        // Cumuls additionnés à la lecture avec l'ancien champ public tant que la migration n'a pas tourné.
        const { refRevenusPartner } = await import('@/lib/prive/serveur');
        await refRevenusPartner(db, partnerDocId).set({
          balance: FV.increment(partnerNetCents),
          totalRevenue: FV.increment(amountTotal),
          commissionPaid: FV.increment(applicationFeeAmountFromMeta),
          lastSaleAt: FV.serverTimestamp(),
        }, { merge: true });

        const wtRef = db.collection('walletTransactions').doc();
        await wtRef.set({
          walletTransactionId: wtRef.id,
          partnerId: partnerDocId,
          type: 'invite_accept_credit',
          amountCents: partnerNetCents,
          grossAmountCents: amountTotal,
          commissionCents: applicationFeeAmountFromMeta,
          currency: 'CHF',
          stripeSessionId,
          stripePaymentIntentId: paymentIntentId,
          sessionId,
          bookingId: bookingIdResult,
          inviteId,
          userId: toUserId,
          createdAt: FV.serverTimestamp(),
        });
      } else {
        await logErr(db, FV, `[in-house wallet invite-accept] partner doc introuvable pour partnerId=${partnerIdFromMeta}`, stripeSessionId);
      }
    } catch (walletErr) {
      const m = walletErr instanceof Error ? walletErr.message : String(walletErr);
      await logErr(db, FV, `[in-house wallet invite-accept] crédit partner échoué: ${m}`, stripeSessionId);
    }
  }
}

// =============================================================
/**
 * Phase 9 SC2 c4/6 — handleInvitePrepayPayment.
 *
 * Webhook Stripe consume metadata.mode='invite-prepay' (route /api/checkout SC2 c3/6) :
 *  1. Idempotency dual : transactions.stripeSessionId + invite.inviterPaymentIntentId
 *  2. runTransaction atomic :
 *     - Verify invite.status='pending' + invite.mode in ['split', 'gift']
 *     - Update invite.inviterPaymentIntentId + transaction record type='invite_prepay'
 *  3. Post-commit best-effort : sendEmail confirmation A
 */
async function handleInvitePrepayPayment(
  stripeCheckout: Record<string, unknown>,
  stripe: InstanceType<typeof import('stripe').default>,
): Promise<void> {
  const { db, FV } = await initAdmin();
  const meta = (stripeCheckout.metadata || {}) as Record<string, string>;

  const inviteId = meta.inviteId;
  const fromUserId = meta.fromUserId;
  const inviteMode = meta.inviteMode || 'split';
  const partnerIdFromMeta = meta.partnerId || '';
  const applicationFeeAmountFromMeta = parseInt(meta.applicationFeeAmount || '0');
  const stripeSessionId = stripeCheckout.id as string;
  const paymentIntentId = (stripeCheckout.payment_intent as string) || '';
  const amountTotal = (stripeCheckout.amount_total as number) || 0;

  if (!inviteId || !fromUserId) {
    await logErr(db, FV, 'Webhook invite-prepay sans inviteId/fromUserId', stripeSessionId);
    return;
  }
  if (!paymentIntentId) {
    await logErr(db, FV, 'Webhook invite-prepay sans payment_intent', stripeSessionId);
    return;
  }

  // 1a. Idempotency #1 — transaction stripeSessionId déjà créée ?
  const existingTx = await db
    .collection('transactions')
    .where('stripeSessionId', '==', stripeSessionId)
    .limit(1)
    .get();
  if (!existingTx.empty) return;

  // 1b. Idempotency #2 — invite.inviterPaymentIntentId déjà set (replay-safe)
  const inviteRef = db.collection('invites').doc(inviteId);
  const inviteSnap = await inviteRef.get();
  if (!inviteSnap.exists) {
    await logErr(db, FV, `Invite ${inviteId} introuvable webhook invite-prepay`, stripeSessionId);
    return;
  }
  const inviteData = inviteSnap.data() as Record<string, unknown>;
  if (inviteData.inviterPaymentIntentId) {
    console.warn(
      `[handleInvitePrepayPayment] invite ${inviteId} inviterPaymentIntentId déjà set (replay/race)`,
    );
    return;
  }
  if (inviteData.status !== 'pending') {
    console.warn(
      `[handleInvitePrepayPayment] invite ${inviteId} status='${inviteData.status}' ≠ 'pending' (replay/race)`,
    );
    return;
  }
  if (inviteData.mode !== 'split' && inviteData.mode !== 'gift') {
    await logErr(
      db,
      FV,
      `Invite ${inviteId} mode='${inviteData.mode}' invalid pour invite-prepay`,
      stripeSessionId,
    );
    return;
  }

  // 2. Detect payment method
  let pm = 'card';
  const pmTypes = stripeCheckout.payment_method_types as string[] | undefined;
  if (pmTypes?.includes('twint') && paymentIntentId) {
    try {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      if (pi.payment_method_types?.includes('twint')) pm = 'twint';
    } catch {
      /* ok */
    }
  }

  // 3. Transaction atomique : update invite + create transaction
  try {
    await db.runTransaction(async (tx) => {
      const inviteSnapTx = await tx.get(inviteRef);
      if (!inviteSnapTx.exists) throw new Error(`Invite ${inviteId} disparu`);
      const dataTx = inviteSnapTx.data() as Record<string, unknown>;
      if (dataTx.inviterPaymentIntentId) {
        throw new Error(`Invite ${inviteId} inviterPaymentIntentId déjà set (race)`);
      }
      if (dataTx.status !== 'pending') {
        throw new Error(`Invite ${inviteId} not pending (race)`);
      }

      // Update invite
      tx.update(inviteRef, {
        inviterPaymentIntentId: paymentIntentId,
      });

      // Transaction record
      const txRef = db.collection('transactions').doc();
      tx.set(txRef, {
        transactionId: txRef.id,
        stripeSessionId,
        stripePaymentIntentId: paymentIntentId,
        userId: fromUserId,
        type: 'invite_prepay',
        amount: amountTotal,
        currency: 'CHF',
        paymentMethod: pm,
        status: 'succeeded',
        metadata: meta,
        package: '',
        creditsGranted: 0,
        sessionId: meta.sessionId || '',
        inviteId,
        createdAt: FV.serverTimestamp(),
        completedAt: FV.serverTimestamp(),
      });
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await logErr(db, FV, `[handleInvitePrepayPayment] ${errMsg}`, stripeSessionId);
    return;
  }

  // 4. Post-commit : notif fromUserId (best-effort)
  try {
    const nRef = db.collection('notifications').doc();
    const titleByMode = inviteMode === 'gift' ? 'Cadeau facturé' : 'Ta part facturée';
    const bodyByMode =
      inviteMode === 'gift'
        ? `Tu as payé l'intégralité (${(amountTotal / 100).toFixed(2)} CHF). En attente de la réponse de l'invité·e.`
        : `Ta part (${(amountTotal / 100).toFixed(2)} CHF) est facturée. En attente que l'invité·e paye sa part.`;
    await nRef.set({
      notificationId: nRef.id,
      userId: fromUserId,
      type: 'payment',
      title: titleByMode,
      body: bodyByMode,
      data: { inviteId, paymentIntentId, inviteMode },
      isRead: false,
      createdAt: FV.serverTimestamp(),
    });
  } catch {
    /* silent */
  }

  // Fix #144 (extension) — Mode in-house wallet : crédit partner.balance pour
  // la part inviter (Split = sa part, Gift = totalité). Pas de Stripe Connect
  // transfer : tout reste sur le compte plateforme et on crédite le wallet
  // Firestore que Bassi vire ensuite manuellement.
  //
  // NB : si l'invitation Split/Gift est ensuite declined/expired, refundForInvite
  // remboursera A via Stripe. Le wallet partner sera reverssé par
  // handleChargeRefunded (vague 2 reverseCommissionForRefund) qui scanne les
  // walletTransactions liés à ce paymentIntentId.
  if (partnerIdFromMeta && amountTotal > 0) {
    try {
      const partnerNetCents = Math.max(0, amountTotal - applicationFeeAmountFromMeta);
      const { findPartnerDoc } = await import('@/lib/partner/findPartnerDoc');
      const partnerDocId = await findPartnerDoc(db, partnerIdFromMeta);
      if (partnerDocId) {
        // 287 — revenus PRIVÉS : partners/{id}/prive/revenus (le document public est lisible par tous).
        // Cumuls additionnés à la lecture avec l'ancien champ public tant que la migration n'a pas tourné.
        const { refRevenusPartner } = await import('@/lib/prive/serveur');
        await refRevenusPartner(db, partnerDocId).set({
          balance: FV.increment(partnerNetCents),
          totalRevenue: FV.increment(amountTotal),
          commissionPaid: FV.increment(applicationFeeAmountFromMeta),
          lastSaleAt: FV.serverTimestamp(),
        }, { merge: true });

        const wtRef = db.collection('walletTransactions').doc();
        await wtRef.set({
          walletTransactionId: wtRef.id,
          partnerId: partnerDocId,
          type: inviteMode === 'gift' ? 'invite_gift_credit' : 'invite_prepay_credit',
          amountCents: partnerNetCents,
          grossAmountCents: amountTotal,
          commissionCents: applicationFeeAmountFromMeta,
          currency: 'CHF',
          stripeSessionId,
          stripePaymentIntentId: paymentIntentId,
          sessionId: meta.sessionId || '',
          inviteId,
          userId: fromUserId,
          createdAt: FV.serverTimestamp(),
        });
      } else {
        await logErr(db, FV, `[in-house wallet invite-prepay] partner doc introuvable pour partnerId=${partnerIdFromMeta}`, stripeSessionId);
      }
    } catch (walletErr) {
      const m = walletErr instanceof Error ? walletErr.message : String(walletErr);
      await logErr(db, FV, `[in-house wallet invite-prepay] crédit partner échoué: ${m}`, stripeSessionId);
    }
  }
}

// =============================================================
// Phase B — processCommission est extracté dans src/lib/referral/processCommission.ts
// (importé en tête de fichier). La logique est désormais paramétrable via
// user.commission.{creator|invite}.{mode,value} avec defaults rétro-compat
// (creator percent 10%, invite free-class 1).
//
// =============================================================
export async function handleExpired(session: Record<string, unknown>) {
  const { db, FV } = await initAdmin();
  const sid = session.id as string;
  const tx = await db.collection('transactions').where('stripeSessionId', '==', sid).limit(1).get();
  if (!tx.empty) await tx.docs[0].ref.update({ status: 'failed' });
  const uid = (session.metadata as Record<string, string>)?.userId;
  if (uid) await logErr(db, FV, `Session expirée: ${sid}`, uid);
}

export async function handleSubCancelled(sub: Record<string, unknown>) {
  const { db, FV } = await initAdmin();
  const meta = (sub.metadata || {}) as Record<string, string>;
  // 287 — une annulation ne désactive une fiche que si : paquet partner_monthly, fiche appartenant à meta.userId
  // (jamais le partnerId des metadata seul : avant la 287 il venait du corps de la requête du checkout, et
  // n'importe qui pouvait désactiver la fiche d'un autre en annulant SON abonnement), et abonnement annulé ==
  // abonnement enregistré sur la fiche. Sinon : une ligne errorLogs, aucune désactivation.
  // Une erreur de recherche REMONTE (le webhook répond 5xx, Stripe réessaie).
  if (meta.packageId === 'partner_monthly' || meta.partnerId) {
    const rid = meta.userId || '';
    const abonnement = typeof sub.id === 'string' ? sub.id : '';
    const { trouverFichePartenaire, emailDuCompteOuAucun } = await import('@/lib/partner/acces');
    const fiche = meta.packageId === 'partner_monthly' && rid ? await trouverFichePartenaire(db, rid, emailDuCompteOuAucun) : null;
    const refus = meta.packageId !== 'partner_monthly' ? 'paquet ≠ partner_monthly'
      : !rid ? 'metadata.userId absent'
      : !fiche?.docId ? 'aucune fiche rattachée à ce compte'
      : (meta.partnerId && meta.partnerId !== String(fiche.docId)) ? `metadata.partnerId=${meta.partnerId} ≠ fiche ${fiche.docId}`
      : (!abonnement || fiche.stripeSubscriptionId !== abonnement) ? `abonnement ${abonnement || '?'} ≠ abonnement enregistré ${fiche.stripeSubscriptionId || '(aucun)'}`
      : '';
    if (refus) {
      await logErr(db, FV, `[287] annulation partenaire refusée (${refus}) — aucune désactivation`, rid);
    } else {
      await db.collection('partners').doc(String(fiche!.docId)).update({
        subscriptionStatus: 'cancelled',
        isActive: false,
        updatedAt: FV.serverTimestamp(),
      });
    }
  }

  const userId = meta.userId;
  const isPremium = meta.isPremium === 'true';
  if (userId && isPremium) {
    await db.collection('users').doc(userId).update({
      isPremium: false,
      premiumCancelledAt: FV.serverTimestamp(),
      updatedAt: FV.serverTimestamp(),
    });
    const nRef = db.collection('notifications').doc();
    await nRef.set({
      notificationId: nRef.id, userId, type: 'payment',
      title: 'Abonnement Premium annulé',
      body: 'Votre abonnement Premium a été annulé. Vous conservez vos crédits restants.',
      data: {}, isRead: false, createdAt: FV.serverTimestamp(),
    });
  }
}

export async function handleSubUpdated(sub: Record<string, unknown>) {
  const { db, FV } = await initAdmin();
  const meta = (sub.metadata || {}) as Record<string, string>;
  const userId = meta.userId;
  const status = sub.status as string;
  if (userId && meta.isPremium === 'true') {
    const isPremiumActive = status === 'active' || status === 'trialing';
    await db.collection('users').doc(userId).update({
      isPremium: isPremiumActive,
      updatedAt: FV.serverTimestamp(),
    });
  }
}

export async function handleInvoicePaid(invoice: Record<string, unknown>) {
  const { db, FV } = await initAdmin();
  const subId = invoice.subscription as string;
  if (!subId) return;

  const lines = invoice.lines as Record<string, unknown>;
  const data = (lines?.data as Array<Record<string, unknown>>) || [];
  if (data.length === 0) return;

  const subMeta = (data[0]?.metadata || {}) as Record<string, string>;
  const userId = subMeta.userId;
  const isPremium = subMeta.isPremium === 'true';
  const packageId = subMeta.packageId || '';

  if (!userId || !isPremium) return;

  const RENEWAL_CREDITS: Record<string, number> = {
    'premium_monthly': 5,
    'premium_yearly': 5,
  };
  const credits = RENEWAL_CREDITS[packageId] || 5;

  const batch = db.batch();
  const userRef = db.collection('users').doc(userId);
  batch.update(userRef, {
    credits: FV.increment(credits),
    isPremium: true,
    updatedAt: FV.serverTimestamp(),
  });

  const creditRef = db.collection('credits').doc();
  batch.set(creditRef, {
    creditId: creditRef.id, userId, type: 'purchase', amount: credits,
    balance: 0,
    description: `Renouvellement Premium — ${credits} crédits`,
    relatedId: subId, createdAt: FV.serverTimestamp(),
  });

  const nRef = db.collection('notifications').doc();
  batch.set(nRef, {
    notificationId: nRef.id, userId, type: 'payment',
    title: 'Premium renouvelé',
    body: `${credits} crédits ajoutés à votre compte.`,
    data: { packageId }, isRead: false, createdAt: FV.serverTimestamp(),
  });

  const amountPaid = ((invoice.amount_paid as number) || 0) / 100;
  batch.set(db.collection('analytics').doc('global'), {
    totalRevenue: FV.increment(amountPaid), lastUpdated: FV.serverTimestamp(),
  }, { merge: true });

  await batch.commit();
}

export async function handleInvoiceFailed(invoice: Record<string, unknown>) {
  const { db, FV } = await initAdmin();
  const lines = invoice.lines as Record<string, unknown>;
  const data = (lines?.data as Array<Record<string, unknown>>) || [];
  if (data.length === 0) return;

  const subMeta = (data[0]?.metadata || {}) as Record<string, string>;
  const userId = subMeta.userId;
  if (!userId) return;

  const nRef = db.collection('notifications').doc();
  await nRef.set({
    notificationId: nRef.id, userId, type: 'payment',
    title: 'Échec de paiement',
    body: 'Le renouvellement de votre abonnement a échoué. Mettez à jour votre moyen de paiement.',
    data: {}, isRead: false, createdAt: FV.serverTimestamp(),
  });
}

async function logErr(db: FirebaseFirestore.Firestore, FV: typeof import('firebase-admin/firestore').FieldValue, msg: string, rid: string) {
  const ref = db.collection('errorLogs').doc();
  await ref.set({
    logId: ref.id, source: 'backend', level: 'error', message: msg,
    stackTrace: '', userId: rid, url: '/api/webhooks/stripe', userAgent: 'server',
    metadata: {}, resolved: false, resolvedAt: null, createdAt: FV.serverTimestamp(),
  });
}

// =============================================================
// Phase 9.5 c26 BUG DD — Boost partner Stripe webhook handler.
//
// Dispatched depuis handlePaymentSuccess quand metadata.type === 'boost'
// (set par /api/boost-checkout/route.ts). Crée le doc boosts/{auto-id}
// SERVER-SIDE pour empêcher qu'un user puisse forger un sessionId factice
// et activer un boost gratuit en visitant /partner/boost?status=success.
//
// Idempotence : check qu'un doc avec ce stripeSessionId n'existe pas déjà
// avant d'écrire (les webhooks Stripe peuvent être rejoués sur retry).
// =============================================================
const BOOST_DURATION_HOURS: Record<string, number> = {
  '24h': 24,
  '3d': 72,
  '7d': 168,
};

async function handleBoostPayment(session: Record<string, unknown>) {
  const { db, FV } = await initAdmin();
  const meta = (session.metadata || {}) as Record<string, string>;
  const stripeSessionId = session.id as string;
  const amountTotal = (session.amount_total as number) || 0;

  const partnerId = meta.partnerId || '';
  const duration = meta.duration || '';
  const city = meta.city || '';
  const country = meta.country || '';
  // BUG #69 — activityId lue depuis metadata (passée par /api/boost-checkout).
  // Persistée sur le doc boosts/ pour permettre au filtre Discovery de cibler
  // uniquement cette activité (et non toutes les activités du partenaire).
  const activityId = meta.activityId || '';
  // R3b-2 — l'autre sorte de cible : une offre du catalogue Afroboost,
  // référencée par son identifiant stable. RIEN d'autre de l'offre n'est
  // recopié ici — ni titre, ni prix, ni lieu, ni propriétaire : le catalogue
  // Afroboost reste la source de vérité, ce document n'en garde que l'adresse.
  const afroboostOfferId = meta.afroboostOfferId || '';

  if (!partnerId || !BOOST_DURATION_HOURS[duration]) {
    await logErr(
      db,
      FV,
      `[Boost] metadata invalide partnerId="${partnerId}" duration="${duration}"`,
      stripeSessionId,
    );
    return;
  }

  // Idempotence : skip si webhook rejoué (doc déjà créé pour ce sessionId).
  const existing = await db
    .collection('boosts')
    .where('stripeSessionId', '==', stripeSessionId)
    .limit(1)
    .get();
  if (!existing.empty) {
    console.log(`[Boost] Webhook rejoué, doc déjà présent : ${existing.docs[0].id}`);
    return;
  }

  const hours = BOOST_DURATION_HOURS[duration];
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

  const boostDoc: Record<string, unknown> = {
    partnerId,
    city,
    country,
    duration,
    active: true,
    stripeSessionId,
    amountChf: amountTotal / 100,
    expiresAt,
    createdAt: FV.serverTimestamp(),
  };
  // BUG #69 — n'écrit activityId que si présent (backward-compat avec d'anciens
  // boosts payés via flow Stripe pre-fix qui n'ont pas activityId en metadata).
  // R3b-2 — une cible et une seule : si les deux champs arrivaient (metadata
  // trafiquée ou rejouée d'une autre version), on écrit l'activité et on
  // IGNORE l'offre, plutôt que de produire un document ambigu que rien ne
  // saurait plus lire.
  if (activityId) {
    boostDoc.activityId = activityId;
  } else if (afroboostOfferId) {
    boostDoc.afroboostOfferId = afroboostOfferId;
  }
  const ref = await db.collection('boosts').add(boostDoc);

  const cibleLog = activityId
    ? `activityId=${activityId}`
    : afroboostOfferId
      ? `afroboostOfferId=${afroboostOfferId}`
      : 'cible=(legacy)';
  console.log(`[Boost] Activé doc=${ref.id} partnerId=${partnerId} ${cibleLog} duration=${duration} city=${city}`);
}

// =============================================================
// Vague 2 — Stripe `charge.refunded` handler.
//
// Quand Bassi rembourse une charge via le Stripe dashboard (full ou partiel),
// Stripe émet `charge.refunded`. La commission partenaire / parrainage qui
// avait été appliquée au moment du paiement DOIT être annulée au prorata —
// sinon le partenaire reste payé alors que le client a été remboursé.
//
// On délègue toute la logique métier à `reverseCommissionForRefund` (testable
// isolément, voir src/lib/referral/reverseCommission.ts). Ce wrapper ne fait
// qu'extraire les bons champs du payload Stripe et logger le résultat.
//
// Idempotence : double protection.
//   - Vague 1 : event.id Stripe gated par claimWebhookEvent côté route.ts.
//   - Helper  : check (paymentIntentId, refundId) sur /commissionReversals
//     avant d'écrire — si un retry passe la vague 1 (cooldown failed expiré),
//     le helper skip quand même.
// =============================================================
export async function handleChargeRefunded(charge: Record<string, unknown>): Promise<void> {
  const { db, FV } = await initAdmin();
  const chargeId = (charge.id as string) || '';
  const paymentIntentId = (charge.payment_intent as string) || '';
  const totalAmountCents = (charge.amount as number) || 0;
  // `amount_refunded` est cumulatif côté Stripe (total remboursé sur cette
  // charge à date). Si Bassi fait 2 refunds partiels successifs, on aura 2
  // events `charge.refunded`. Pour reverser le delta du dernier refund, on
  // lit le dernier objet refund dans `charge.refunds.data[0]` (le plus
  // récent — Stripe ordonne par created desc).
  const refundsObj = charge.refunds as Record<string, unknown> | undefined;
  const refundsData = (refundsObj?.data as Array<Record<string, unknown>> | undefined) || [];
  const lastRefund = refundsData[0];
  const refundAmountCents = lastRefund
    ? ((lastRefund.amount as number) || 0)
    : ((charge.amount_refunded as number) || 0);
  const refundId = lastRefund ? ((lastRefund.id as string) || '') : '';

  if (!paymentIntentId) {
    await logErr(db, FV, '[charge.refunded] payload sans payment_intent', chargeId);
    return;
  }
  if (!refundAmountCents || refundAmountCents <= 0) {
    await logErr(db, FV, '[charge.refunded] refundAmountCents <= 0', chargeId);
    return;
  }

  try {
    const { reverseCommissionForRefund } = await import('@/lib/referral/reverseCommission');
    const result = await reverseCommissionForRefund({
      db,
      FV,
      paymentIntentId,
      refundAmountCents,
      totalAmountCents,
      refundId,
    });
    if (result.reversed) {
      console.log(
        `[charge.refunded] reversed=${result.reversalsCreated} pi=${paymentIntentId} refundId=${refundId} amountRefunded=${refundAmountCents} of total=${totalAmountCents}`,
      );
    } else {
      console.log(
        `[charge.refunded] no-op (${result.reason}) pi=${paymentIntentId} refundId=${refundId}`,
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logErr(db, FV, `[charge.refunded] reverseCommission échec: ${msg}`, chargeId);
    // On NE re-throw PAS — un échec du reverse ne doit pas bloquer le webhook,
    // l'event sera marqué completed et Bassi pourra inspecter errorLogs.
  }
}
