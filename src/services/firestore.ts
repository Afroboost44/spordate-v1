/**
 * Spordateur V2 — Service Firestore central
 * Remplace l'ancien db.ts avec support complet de toutes les collections
 */

import { lireAvecRepli } from '@/lib/prive/chemins';
import { db, auth, isFirebaseConfigured } from '@/lib/firebase';
import {
  doc, setDoc, getDoc, getDocs, addDoc, updateDoc, deleteDoc,
  query, collection, where, orderBy, limit, onSnapshot,
  increment, serverTimestamp, Timestamp, writeBatch, runTransaction,
  type DocumentReference, type Query, type Unsubscribe, type Firestore,
  startAfter, type DocumentSnapshot, type FieldValue,
} from 'firebase/firestore';

import type {
  UserProfile, UserPreferences, Match, Activity, Booking,
  CreditEntry, Transaction, Creator, Partner, Referral,
  Payout, Chat, ChatMessage, Notification, ErrorLog,
  AnalyticsGlobal, AnalyticsDaily, CreditPackage, CreditType,
  Session, SessionStatus, PricingTier, PricingTierKind,
} from '@/types/firestore';
import { CREDIT_PACKAGES } from '@/types/firestore';
import { scanMessageL1 } from '@/lib/anti-leak/regex';
import type { AntiLeakInput, AntiLeakOutput } from '@/ai/types';
import { sendEmail } from '@/lib/email/sendEmail';
import { MAX_REFERRALS_PER_USER } from '@/lib/referral/limits';
import {
  validatePayoutRequest,
  PAYOUT_BELOW_MINIMUM_ERROR,
  INSUFFICIENT_BALANCE_ERROR,
  MIN_PAYOUT_CHF,
} from '@/lib/creators/limits';
import { getAdminSetting } from '@/lib/admin/settings';

// ===================== HELPERS =====================

function getCollection(name: string) {
  if (!db) throw new Error('Firestore non initialisé');
  return collection(db, name);
}

function getDocRef(collectionName: string, docId: string) {
  if (!db) throw new Error('Firestore non initialisé');
  return doc(db, collectionName, docId);
}

/** Générer un code referral unique SPORT-XXXX */
export function generateReferralCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = 'SPORT-';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/** Date du jour au format YYYY-MM-DD */
function todayString(): string {
  return new Date().toISOString().split('T')[0];
}

// ===================== USERS =====================

/**
 * Résultat enrichi de createUser. On expose le profil créé + le statut typé
 * du traitement parrainage pour que le caller (AuthContext) puisse afficher
 * un toast non-bloquant si le code est invalide. Comportement legacy préservé :
 * l'inscription réussit toujours, peu importe le statut du parrainage.
 */
export interface CreateUserResult {
  profile: UserProfile;
  referralStatus: ReferralSignupResult;
}

export async function createUser(data: Partial<UserProfile> & { uid: string; email: string }): Promise<CreateUserResult> {
  const user: Partial<UserProfile> = {
    uid: data.uid,
    // 287 — l'e-mail n'est plus écrit dans le document public : le serveur le lit sur Firebase Auth
    // (lib/prive/serveur.ts, lireEmailMembre), le navigateur dans user.email.
    displayName: data.displayName || '',
    photoURL: data.photoURL || '',
    bio: data.bio || '',
    gender: data.gender || 'other',
    city: data.city || '',
    canton: data.canton || '',
    sports: data.sports || [],
    credits: 0,
    referralCode: data.referralCode || generateReferralCode(),
    referredBy: data.referredBy || '',
    isCreator: false,
    role: 'user',
    isPremium: false,
    // 276 — fcmToken n'est plus créé dans le document public (il vit dans users/{uid}/prive/compte).
    language: 'fr',
    onboardingComplete: false,
    lastActive: serverTimestamp() as unknown as Timestamp,
    createdAt: serverTimestamp() as unknown as Timestamp,
    updatedAt: serverTimestamp() as unknown as Timestamp,
  };

  await setDoc(getDocRef('users', data.uid), user);

  // Mettre à jour analytics global
  await updateAnalyticsOnNewUser();

  // Traiter le parrainage si referredBy existe. On capture le statut pour
  // le remonter au caller (UX toast côté AuthContext). Si pas de referredBy,
  // on retourne 'no-code' (caller ignore — pas de toast).
  let referralStatus: ReferralSignupResult = { status: 'no-code' };
  if (data.referredBy) {
    referralStatus = await processReferralSignup(data.uid, data.referredBy);
  }

  return { profile: user as UserProfile, referralStatus };
}

export async function getUser(uid: string): Promise<UserProfile | null> {
  // Fix #199 — Guard défensif. Avant : si uid empty/undefined, getDocRef
  // construisait `doc(db, 'users', '')` qui throw FirebaseError 'Invalid
  // document reference. Document references must have an even number of
  // segments, but users has 1'. Cette erreur cascadait sur loadConversations
  // dans /chat → toute la liste de conv crashait → user voit "Pas encore de
  // conversations" alors qu'il avait peut-être 10 conv saines. Maintenant :
  // early-return null sur uid invalide, le caller skip et continue.
  if (!uid || typeof uid !== 'string' || uid.length === 0) {
    console.warn('[getUser] called with invalid uid:', uid);
    return null;
  }
  // 276 — la lecture d'un profil NON FINI ou supprimé est désormais refusée par les règles
  // (sauf propriétaire et admin). Un refus vaut « profil indisponible » : null, comme un
  // document absent. Sans cela, un seul interlocuteur non fini viderait toute la liste du chat
  // (même cascade que Fix #199 ci-dessus). Toute autre erreur remonte comme avant.
  try {
    const snap = await getDoc(getDocRef('users', uid));
    return snap.exists() ? ({ ...snap.data(), uid: snap.id } as UserProfile) : null;
  } catch (err) {
    if ((err as { code?: string })?.code === 'permission-denied') return null;
    throw err;
  }
}

export async function updateUser(uid: string, data: Partial<UserProfile>): Promise<void> {
  await updateDoc(getDocRef('users', uid), {
    ...data,
    updatedAt: serverTimestamp(),
  });

  // Phase 9 SC4 c5/6 — IA modération bio profil (Q4=B fire-and-forget client-side).
  // Trigger si bio dans le payload + non-vide. Cache 24h hash exact dedup côté flow
  // (re-call sans changement = cache hit, no Gemini API call).
  if (typeof fetch !== 'undefined' && typeof data.bio === 'string' && data.bio.length > 0) {
    void fetch(`/api/users/${uid}/moderate-bio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bio: data.bio }),
    }).catch((err) => {
      console.warn('[updateUser] fire-and-forget bio moderation failed (non-blocking)', {
        uid,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }
}

/**
 * Phase 8 sub-chantier 0 (additif). Helper typé pour le toggle `aiSuggestionsOptIn`.
 *
 * Sucre syntaxique sur `updateUser(uid, { aiSuggestionsOptIn })` : évite le cast
 * `Partial<UserProfile>` côté UI (cohérent ergonomie services). Self-only enforcé
 * par firestore.rules `/users/{uid}` update isOwner ; `false` = opt-out explicite,
 * `true` = recevoir suggestions, `undefined` (jamais écrit ici) = opt-in implicite
 * doctrine §D.Q1.
 */
export async function updateUserAiOptIn(uid: string, optIn: boolean): Promise<void> {
  await updateUser(uid, { aiSuggestionsOptIn: optIn });
}

export async function updateUserCredits(uid: string, amount: number, type: CreditType, description: string, relatedId = ''): Promise<number> {
  if (!db) throw new Error('Firestore non initialisé');

  const batch = writeBatch(db);
  const userRef = getDocRef('users', uid);

  // Lire le solde actuel
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) throw new Error('Utilisateur non trouvé');
  const currentCredits = userSnap.data().credits || 0;
  const newBalance = currentCredits + amount;

  if (newBalance < 0) throw new Error('Crédits insuffisants');

  // Mettre à jour le solde user
  batch.update(userRef, { credits: increment(amount), updatedAt: serverTimestamp() });

  // Créer l'entrée dans credits
  const creditRef = doc(getCollection('credits'));
  batch.set(creditRef, {
    creditId: creditRef.id,
    userId: uid,
    type,
    amount,
    balance: newBalance,
    description,
    relatedId,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return newBalance;
}

export async function getUsersByReferralCode(code: string): Promise<UserProfile | null> {
  // 276 — les règles n'autorisent la liste de `users` qu'aux requêtes filtrées sur
  // onboardingComplete == true (profils finis). Sans ce filtre, la requête entière est refusée.
  const q = query(getCollection('users'), where('referralCode', '==', code), where('onboardingComplete', '==', true), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return { ...snap.docs[0].data(), uid: snap.docs[0].id } as UserProfile;
}

// ===================== MATCHES =====================

export async function createMatch(data: Omit<Match, 'matchId' | 'createdAt'>): Promise<string> {
  if (!db) throw new Error('Firestore non initialisé');

  const ref = doc(getCollection('matches'));
  const matchData = {
    ...data,
    matchId: ref.id,
    userIds: data.userIds.sort(), // Toujours trié
    chatUnlocked: false,
    createdAt: serverTimestamp(),
  };

  await setDoc(ref, matchData);

  // Créer le chat associé (chatId = matchId)
  await setDoc(getDocRef('chats', ref.id), {
    chatId: ref.id,
    participants: matchData.userIds,
    lastMessage: '',
    lastMessageAt: serverTimestamp(),
    unreadCount: { [matchData.userIds[0]]: 0, [matchData.userIds[1]]: 0 },
  });

  // Notifications aux 2 utilisateurs
  for (const uid of data.userIds) {
    await createNotification(uid, 'match', 'Nouveau match !', 'Tu as un nouveau Sport Date potentiel', { matchId: ref.id });
  }

  return ref.id;
}

export async function getMatch(matchId: string): Promise<Match | null> {
  const snap = await getDoc(getDocRef('matches', matchId));
  return snap.exists() ? (snap.data() as Match) : null;
}

export async function getUserMatches(uid: string, status?: string): Promise<Match[]> {
  try {
    let q: Query;
    if (status) {
      q = query(getCollection('matches'), where('userIds', 'array-contains', uid), where('status', '==', status), orderBy('createdAt', 'desc'));
    } else {
      q = query(getCollection('matches'), where('userIds', 'array-contains', uid), orderBy('createdAt', 'desc'));
    }
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as Match);
  } catch (err) {
    // Fallback: index might not be ready yet, try without orderBy
    console.warn('[getUserMatches] Index not ready, fetching without orderBy:', err);
    try {
      let q: Query;
      if (status) {
        q = query(getCollection('matches'), where('userIds', 'array-contains', uid), where('status', '==', status));
      } else {
        q = query(getCollection('matches'), where('userIds', 'array-contains', uid));
      }
      const snap = await getDocs(q);
      const matches = snap.docs.map(d => d.data() as Match);
      // Sort client-side
      matches.sort((a, b) => {
        const dateA = a.createdAt?.toDate?.()?.getTime?.() || 0;
        const dateB = b.createdAt?.toDate?.()?.getTime?.() || 0;
        return dateB - dateA;
      });
      return matches;
    } catch (err2) {
      console.error('[getUserMatches] Fallback also failed:', err2);
      return [];
    }
  }
}

export async function updateMatch(matchId: string, data: Partial<Match>): Promise<void> {
  await updateDoc(getDocRef('matches', matchId), data);
}

export async function unlockChat(matchId: string): Promise<void> {
  if (!db) throw new Error('Firestore non initialisé');
  // Step 1: Unlock the match (update chatUnlocked to true)
  await updateDoc(getDocRef('matches', matchId), { chatUnlocked: true });
  // Step 2: Add system message (now that chatUnlocked is true, the rule allows it)
  try {
    const msgRef = doc(collection(db, 'chats', matchId, 'messages'));
    await setDoc(msgRef, {
      messageId: msgRef.id,
      senderId: 'system',
      text: 'Le chat est débloqué ! Planifiez votre Sport Date 🎾',
      type: 'system',
      readBy: [],
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-critical: webhook may also create this message
    console.warn('[unlockChat] System message creation failed (webhook may handle it):', err);
  }
}

// ===================== ACTIVITIES =====================

export async function createActivity(data: Omit<Activity, 'activityId' | 'createdAt' | 'updatedAt' | 'currentParticipants' | 'rating' | 'reviewCount'>): Promise<string> {
  const ref = doc(getCollection('activities'));
  await setDoc(ref, {
    ...data,
    activityId: ref.id,
    currentParticipants: 0,
    rating: 0,
    reviewCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function getActivity(activityId: string): Promise<Activity | null> {
  const snap = await getDoc(getDocRef('activities', activityId));
  return snap.exists() ? (snap.data() as Activity) : null;
}

export async function getActivities(filters?: { city?: string; sport?: string; partnerId?: string }): Promise<Activity[]> {
  let q = query(getCollection('activities'), where('isActive', '==', true), orderBy('createdAt', 'desc'));

  if (filters?.city) {
    q = query(getCollection('activities'), where('isActive', '==', true), where('city', '==', filters.city), orderBy('createdAt', 'desc'));
  }
  if (filters?.sport) {
    q = query(getCollection('activities'), where('isActive', '==', true), where('sport', '==', filters.sport), orderBy('createdAt', 'desc'));
  }
  if (filters?.partnerId) {
    q = query(getCollection('activities'), where('partnerId', '==', filters.partnerId), orderBy('createdAt', 'desc'));
  }

  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Activity);
}

export async function updateActivity(activityId: string, data: Partial<Activity>): Promise<void> {
  await updateDoc(getDocRef('activities', activityId), { ...data, updatedAt: serverTimestamp() });
}

// ===================== BOOKINGS =====================

export async function createBooking(data: Omit<Booking, 'bookingId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  if (!db) throw new Error('Firestore non initialisé');
  const batch = writeBatch(db);

  const ref = doc(getCollection('bookings'));
  batch.set(ref, {
    ...data,
    bookingId: ref.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Si un match est lié, débloquer le chat
  if (data.matchId && data.status === 'confirmed') {
    batch.update(getDocRef('matches', data.matchId), { chatUnlocked: true });
  }

  // Mettre à jour les participants de l'activité
  if (data.activityId) {
    batch.update(getDocRef('activities', data.activityId), {
      currentParticipants: increment(data.ticketType === 'duo' ? 2 : 1),
    });
  }

  await batch.commit();

  // Notification
  await createNotification(data.userId, 'booking', 'Réservation confirmée !', `Ton ${data.sport} est réservé`, { bookingId: ref.id });

  // Analytics
  await updateAnalyticsOnBooking(data);

  return ref.id;
}

export async function getUserBookings(userId: string): Promise<Booking[]> {
  const q = query(getCollection('bookings'), where('userId', '==', userId), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Booking);
}

export async function updateBooking(bookingId: string, data: Partial<Booking>): Promise<void> {
  await updateDoc(getDocRef('bookings', bookingId), { ...data, updatedAt: serverTimestamp() });
}

// ===================== TRANSACTIONS =====================

export async function createTransaction(data: Omit<Transaction, 'transactionId' | 'createdAt'>): Promise<string> {
  const ref = doc(getCollection('transactions'));
  await setDoc(ref, {
    ...data,
    transactionId: ref.id,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function getTransactionByStripeSession(sessionId: string): Promise<Transaction | null> {
  const q = query(getCollection('transactions'), where('stripeSessionId', '==', sessionId), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0].data() as Transaction;
}

export async function updateTransaction(transactionId: string, data: Partial<Transaction>): Promise<void> {
  await updateDoc(getDocRef('transactions', transactionId), data);
}

// ===================== CREATORS & AFFILIATION =====================

export async function createCreator(uid: string, displayName: string): Promise<Creator> {
  const user = await getUser(uid);
  const referralCode = user?.referralCode || generateReferralCode();

  const creator: Partial<Creator> = {
    creatorId: uid,
    displayName,
    referralCode,
    referralLink: `https://spordateur.com/?ref=${referralCode}`,
    commissionRate: 0.10, // 10% par défaut
    totalEarnings: 0,
    pendingPayout: 0,
    totalReferrals: 0,
    totalPurchases: 0,
    isActive: true,
    payoutMethod: 'twint',
    payoutDetails: {},
    createdAt: serverTimestamp() as unknown as Timestamp,
  };

  await setDoc(getDocRef('creators', uid), creator);
  await updateUser(uid, { isCreator: true, role: 'creator' });

  return creator as Creator;
}

export async function getCreator(creatorId: string): Promise<Creator | null> {
  const snap = await getDoc(getDocRef('creators', creatorId));
  return snap.exists() ? (snap.data() as Creator) : null;
}

/**
 * Résultat typé de processReferralSignup. Permet au caller (AuthContext) de
 * différencier le cas "code inexistant" (toast UX "code non reconnu") du cas
 * "code valide mais self-referral / plafond atteint" (silence : déjà géré
 * côté logique métier, on n'embarrasse pas l'utilisateur).
 *
 * Cf. audit parrainage : Bassi veut savoir si l'utilisateur a tapé un code
 * bidon (ex: faute de frappe sur le code d'un ami) pour afficher un feedback
 * non-bloquant. Les autres statuts restent silencieux.
 */
export type ReferralSignupResult =
  | { status: 'ok'; referrerId: string }
  | { status: 'no-code' }              // pas de code fourni au signup
  | { status: 'code-not-found' }       // code fourni mais inexistant en base
  | { status: 'self-referral' }        // user tente de s'auto-parrainer
  | { status: 'cap-reached' };         // parrain a déjà atteint MAX_REFERRALS_PER_USER

export async function processReferralSignup(newUserId: string, referralCode: string): Promise<ReferralSignupResult> {
  // Garde basique : code vide → rien à faire.
  if (!referralCode || typeof referralCode !== 'string') {
    return { status: 'no-code' };
  }

  // === Fix audit parrainage — VALIDATION code existe =========================
  // Avant ce fix, un user pouvait s'inscrire avec un code bidon (ex: 'FAKE'),
  // ce qui ne créait pas de doc /referrals mais laissait `users/{uid}.referredBy
  // = 'FAKE'` côté caller (cf. createUser ligne ~88). On NE PEUT PAS modifier
  // referredBy ici (le doc est déjà setDoc), mais on bloque toute la suite si
  // le code est introuvable — pas de doc /referrals orphelin, pas d'increment
  // sur un parrain inexistant.
  //
  // On résout le parrain en une passe : creators d'abord (fast path), users
  // ensuite (cas user normal qui a parrainé sans encore être promu creator).
  const creatorQ = query(getCollection('creators'), where('referralCode', '==', referralCode), limit(1));
  const creatorSnap = await getDocs(creatorQ);

  let creatorDoc = creatorSnap.empty ? null : creatorSnap.docs[0];
  let referrerUser: UserProfile | null = null;

  if (!creatorDoc) {
    referrerUser = await getUsersByReferralCode(referralCode);
    if (!referrerUser) {
      // Code inconnu — log silencieux. Inscription du filleul OK, juste pas de
      // bonus parrainage. Pas de throw : on ne casse pas l'onboarding.
      // Le caller (AuthContext) utilise ce statut pour déclencher un toast
      // non-bloquant "code parrainage non reconnu".
      console.warn('[processReferralSignup] code inconnu, skip', { referralCode, newUserId });
      return { status: 'code-not-found' };
    }
    // Auto-promotion creator (comportement legacy préservé).
    await createCreator(referrerUser.uid, referrerUser.displayName);
    const refetch = await getDocs(creatorQ);
    creatorDoc = refetch.empty ? null : refetch.docs[0];
  }

  const referrerId = creatorDoc?.id || referrerUser?.uid;
  if (!referrerId) {
    console.warn('[processReferralSignup] referrerId introuvable après resolve', { referralCode, newUserId });
    // Cas pathologique post-resolve (creator promu mais re-fetch vide) : on
    // mappe sur 'code-not-found' pour la cohérence côté UX (rien n'a été
    // créé en base, c'est un échec silencieux équivalent).
    return { status: 'code-not-found' };
  }

  // === Anti self-referral ====================================================
  // Cas : un user copie-colle son propre code. Bloqué + log explicite.
  if (referrerId === newUserId) {
    console.warn('[processReferralSignup] self-referral bloqué', { referralCode, newUserId });
    return { status: 'self-referral' };
  }

  // === Fix audit parrainage — PLAFOND filleuls ===============================
  // Lit le compteur courant côté users (source de vérité Phase audit) + fallback
  // creators.totalReferrals si users.referralCount pas encore initialisé sur les
  // vieux comptes. Si plafond atteint → skip silencieux (signup OK, pas de bonus).
  const referrerUserSnap = await getDoc(getDocRef('users', referrerId));
  const referrerUserData = referrerUserSnap.exists() ? referrerUserSnap.data() : null;
  const currentReferralCount =
    (referrerUserData as { referralCount?: number } | null)?.referralCount ??
    (creatorDoc?.data() as { totalReferrals?: number } | undefined)?.totalReferrals ??
    0;

  if (currentReferralCount >= MAX_REFERRALS_PER_USER) {
    console.warn('[processReferralSignup] plafond filleuls atteint, skip bonus', {
      referrerId,
      currentReferralCount,
      maxReferralsPerUser: MAX_REFERRALS_PER_USER,
      newUserId,
    });
    return { status: 'cap-reached' };
  }

  // === Création du doc /referrals + incréments ==============================
  // Best-effort : on enchaîne setDoc + updateDoc. Pas de runTransaction ici
  // car les deux writes sont sur des docs différents et l'incrément atomique
  // côté FieldValue.increment suffit pour éviter la race condition de
  // compteur. La fenêtre de race entre check `currentReferralCount` et
  // setDoc est acceptable (worst case : +1 ou +2 filleuls au-delà du plafond).
  const ref = doc(getCollection('referrals'));
  await setDoc(ref, {
    referralId: ref.id,
    referrerId,
    referredUserId: newUserId,
    referralCode,
    status: 'registered',
    totalPurchases: 0,
    totalCommission: 0,
    createdAt: serverTimestamp(),
  });

  // Incrémenter le compteur créateur (legacy : displayé dans /creator/dashboard)
  // ET le compteur user (source de vérité Fix audit pour le check plafond).
  await updateDoc(getDocRef('creators', referrerId), {
    totalReferrals: increment(1),
  });
  await updateDoc(getDocRef('users', referrerId), {
    referralCount: increment(1),
  });

  return { status: 'ok', referrerId };
}

export async function processReferralPurchase(userId: string, amount: number): Promise<void> {
  // Trouver le referral de cet utilisateur
  const q = query(getCollection('referrals'), where('referredUserId', '==', userId), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) return;

  const referral = snap.docs[0].data() as Referral;
  const creator = await getCreator(referral.referrerId);
  if (!creator || !creator.isActive) return;

  const commission = Math.round(amount * creator.commissionRate); // En centimes

  if (!db) return;
  const batch = writeBatch(db);

  // MAJ referral
  batch.update(snap.docs[0].ref, {
    totalPurchases: increment(1),
    totalCommission: increment(commission),
    status: referral.status === 'registered' ? 'first_purchase' : 'active',
  });

  // MAJ créateur
  batch.update(getDocRef('creators', referral.referrerId), {
    totalEarnings: increment(commission),
    pendingPayout: increment(commission),
    totalPurchases: increment(1),
  });

  await batch.commit();
}

export async function getCreatorReferrals(creatorId: string): Promise<Referral[]> {
  const q = query(getCollection('referrals'), where('referrerId', '==', creatorId), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Referral);
}

// ===================== PARTNERS =====================

export async function createPartner(data: Omit<Partner, 'partnerId' | 'createdAt' | 'updatedAt' | 'totalBookings' | 'totalRevenue' | 'rating' | 'reviewCount'>): Promise<string> {
  const ref = doc(getCollection('partners'));
  await setDoc(ref, {
    ...data,
    partnerId: ref.id,
    totalBookings: 0,
    // 287 — revenus : partners/{id}/prive/revenus, écrits par le serveur seulement.
    rating: 0,
    reviewCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function getPartner(partnerId: string): Promise<Partner | null> {
  const snap = await getDoc(getDocRef('partners', partnerId));
  return snap.exists() ? (snap.data() as Partner) : null;
}

export async function getPartners(onlyActive = true): Promise<Partner[]> {
  let q;
  if (onlyActive) {
    q = query(getCollection('partners'), where('isActive', '==', true), where('isApproved', '==', true));
  } else {
    q = query(getCollection('partners'), orderBy('createdAt', 'desc'));
  }
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Partner);
}

export async function updatePartner(partnerId: string, data: Partial<Partner>): Promise<void> {
  await updateDoc(getDocRef('partners', partnerId), { ...data, updatedAt: serverTimestamp() });
}

// ===================== PAYOUTS =====================

export async function requestPayout(creatorId: string, amount: number, method: 'twint' | 'bank_transfer', details: Record<string, string>): Promise<string> {
  const creator = await getCreator(creatorId);
  if (!creator) throw new Error('Créateur non trouvé');

  // === Fix audit créateurs — guard serveur MIN_PAYOUT_CHF =====================
  // Avant ce fix, le minimum 10 CHF n'était imposé QUE côté UI (bouton disabled
  // si pendingPayout < 10). Un attaquant qui bypass via DevTools pouvait POST
  // un payout de 0.01 CHF → spam admin queue + frais bancaires disproportionnés
  // (TWINT/virement > 0.50 CHF/op). On valide ici en pur via validatePayoutRequest
  // (cf. src/lib/creators/limits.ts) qui retourne un code d'erreur typé.
  // L'ordre des checks est important : on rejette le montant trop bas AVANT de
  // checker le solde, pour ne pas révéler le solde courant à un client malformé.
  //
  // Le seuil est paramétrable par Bassi depuis /admin/manage > Tarifs (champ
  // `minPayoutCHF` du doc settings/pricing). Floor absolu côté lib/creators :
  // jamais < MIN_PAYOUT_CHF même si Bassi entre 5. Si Firestore indispo ou
  // champ absent → fallback constante MIN_PAYOUT_CHF (back-compat premier
  // déploiement où le doc n'a pas encore ce champ).
  const minPayout = await getAdminSetting('minPayoutCHF', MIN_PAYOUT_CHF);
  const validation = validatePayoutRequest(amount, creator.pendingPayout, minPayout);
  if (!validation.ok) {
    if (validation.reason === PAYOUT_BELOW_MINIMUM_ERROR) {
      throw new Error(PAYOUT_BELOW_MINIMUM_ERROR);
    }
    if (validation.reason === INSUFFICIENT_BALANCE_ERROR) {
      // On garde le message FR legacy pour ne pas casser les call sites qui
      // matchent sur 'Solde insuffisant' dans leurs toasts (cf. dashboard).
      throw new Error('Solde insuffisant');
    }
  }

  const ref = doc(getCollection('payouts'));
  await setDoc(ref, {
    payoutId: ref.id,
    creatorId,
    amount,
    method,
    details,
    status: 'requested',
    processedBy: '',
    processedAt: null,
    createdAt: serverTimestamp(),
  });

  return ref.id;
}

export async function processPayoutAdmin(payoutId: string, adminId: string, approve: boolean): Promise<void> {
  if (!db) throw new Error('Firestore non initialisé');
  const payoutSnap = await getDoc(getDocRef('payouts', payoutId));
  if (!payoutSnap.exists()) throw new Error('Payout non trouvé');
  const payout = payoutSnap.data() as Payout;

  const batch = writeBatch(db);

  if (approve) {
    batch.update(getDocRef('payouts', payoutId), {
      status: 'completed',
      processedBy: adminId,
      processedAt: serverTimestamp(),
    });
    // Déduire du pendingPayout du créateur
    batch.update(getDocRef('creators', payout.creatorId), {
      pendingPayout: increment(-payout.amount),
    });
  } else {
    batch.update(getDocRef('payouts', payoutId), {
      status: 'rejected',
      processedBy: adminId,
      processedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

// ===================== CHAT =====================

/**
 * Phase 8 sub-chantier 1 commit 3/5 — SHA-256 hex anonymisé du contenu message.
 * Utilise Web Crypto API (Node 20+ + browsers modernes). Cohérent doctrine §C.Q2
 * "hash anonyme du message uniquement" + Privacy §7 (commit d54c7a9).
 */
async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Phase 8 SC2 hotfix — Helper fetch /api/anti-leak (isolation Genkit server-only).
 *
 * Remplace l'import direct de classifyMessageL2 (qui tirait toute la chaîne Genkit
 * dans le bundle client via webpack — fs/tls/net not found au build Vercel).
 * Le route handler /api/anti-leak/route.ts encapsule l'appel Genkit côté serveur.
 *
 * Q5=A defensive : tout échec fetch (network, 4xx, 5xx, 429 rate limit) → fallback
 * motive='ai-error' qui préserve le verdict L1 dans sendMessage().
 */
async function callAntiLeakL2API(input: AntiLeakInput): Promise<AntiLeakOutput> {
  const fallback: AntiLeakOutput = {
    riskScore: 0,
    flagged: false,
    technicalMotive: 'ai-error',
  };

  try {
    const response = await fetch('/api/anti-leak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!response.ok) {
      console.warn('[sendMessage] /api/anti-leak non-OK status:', response.status);
      return fallback;
    }
    return (await response.json()) as AntiLeakOutput;
  } catch (err) {
    console.warn('[sendMessage] /api/anti-leak fetch failed, fallback ai-error:', err);
    return fallback;
  }
}

/**
 * Phase 8 SC3 commit 4/6 — Helper fetch /api/suggest-activities.
 *
 * Trigger automatique au mount d'un chat (cf. ChatWindow useEffect commit 4/6).
 * Le serveur enforce 72h cooldown + opt-out consensus + min 3 catalog → idempotent.
 *
 * Doctrine §D.Q1 default-on : appel sans demander confirmation user. L'utilisateur
 * peut désactiver via /profile aiSuggestionsOptIn (consensus opt-out server-side).
 *
 * Q5=A defensive : tout échec fetch (network, 4xx, 5xx, 429 rate limit) → silent
 * skip + log warn (suggestions = nice-to-have, jamais blocking UX).
 */
export async function triggerSuggestionsIfEligible(chatId: string, userId: string): Promise<void> {
  try {
    const response = await fetch('/api/suggest-activities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId, userId }),
    });
    if (!response.ok) {
      // 4xx / 5xx — silent skip (UX cohérent : suggestions opt-in nice-to-have)
      console.warn(`[triggerSuggestions] /api/suggest-activities ${response.status}`, await response.text().catch(() => ''));
      return;
    }
    // Parse pour observabilité (logs analyse Phase 9). Tous les statuts non-erreur sont OK.
    const data = (await response.json().catch(() => ({}))) as {
      persisted?: boolean;
      cooldownActive?: boolean;
      optedOut?: boolean;
      insufficientCatalog?: boolean;
      aiNoMatch?: boolean;
    };
    if (data.persisted) {
      console.info('[triggerSuggestions] bot message créé (subscribeToMessages stream va le rendre)');
    } else if (data.cooldownActive || data.optedOut || data.insufficientCatalog || data.aiNoMatch) {
      // Silent skip OK doctrine §D.Q2/§D.Q1/§D.Q4 — UX inchangé
    }
  } catch (err) {
    // Network error / fetch fail / parse error — silent skip
    console.warn('[triggerSuggestions] fetch failed (silent skip)', err);
  }
}

// Phase 8 sub-chantier 1 commit 3/5 — DI seam pour tests emulator (cohérent
// pattern __setSessionsDbForTesting). Utilisé UNIQUEMENT par tests/chat/service.test.ts.
let _chatDbOverride: Firestore | null = null;

/**
 * @internal — utilisé UNIQUEMENT par les tests pour injecter un Firestore
 * connecté à l'emulator (cf. tests/chat/service.test.ts).
 * Ne JAMAIS appeler depuis le code de production.
 */
export function __setChatDbForTesting(testDb: Firestore | null): void {
  _chatDbOverride = testDb;
}

/** Récupère le Firestore actif pour les fonctions Chat (test override OU prod global). */
function getChatDb(): Firestore {
  const fbDb = _chatDbOverride ?? db;
  if (!fbDb) throw new Error('Firestore non initialisé');
  return fbDb;
}

/**
 * Phase 8 sub-chantier 1 commit 3/5 + sub-chantier 2 commit 3/6 — sendMessage hybride.
 *
 * Pipeline :
 *   1. Check sender.credits ≥ 1 (defense-in-depth ; rule fait aussi check) — SC1
 *   2. Scan L1 regex anti-leak (silent log doctrine §B ligne 567) — SC1
 *   3. Si scanL1.score === 0.5 (ambigu single-cat) → classifyMessageL2 IA hybride — SC2 :
 *      - IA likely=1     → motive='ai-leak-likely', score=ai.confidence (refine)
 *      - IA likely=0     → motive='ai-leak-unlikely', score=0, flagged=false (downgrade FP L1)
 *      - IA error fallback → motive='ai-error', preserve L1 verdict (Q5=A defensive)
 *   4. Read chat.leakBySender[senderId] courant + compute escalationLevel — SC2
 *   5. Atomic batch : decrement credit + create aiScanLog (motive enrichi) +
 *      create message + chat.leakBySender increment si flagged — SC1+SC2
 *   6. Post-batch : update chat.lastMessage + notification (best-effort) — SC1
 *
 * EscalationLevel mapping (count APRÈS increment) :
 *   - L0 : pas flagged OU count ∈ {2, 4, ≥6} (silent, log seul)
 *   - L2 : count == 1 (toast soft 1er hit doctrine §B)
 *   - L3 : count == 3 (modal post-send rétroactif, doctrine §B Q2=B)
 *   - L4 : count == 5 (admin email — wired commit 5/6 ; flagged=true ne propage pas si motive=ai-error)
 *
 * @throws 'insufficient-credits' si solde < 1.
 * @throws Error firestore si batch rejette (rule cancelled session, etc.).
 * @throws AiError 'rate-limit-exceeded' si Gemini quota atteint (10/user/min, propagation classifier).
 */
export type EscalationLevel = 'L0' | 'L2' | 'L3' | 'L4';

export async function sendMessage(
  chatId: string,
  senderId: string,
  text: string,
): Promise<{
  messageId: string;
  scanScore: number;
  scanFlagged: boolean;
  scanMotive: string;
  escalationLevel: EscalationLevel;
  leakCountAfter: number;
}> {
  const fbDb = getChatDb();

  // Vérifier que le chat est débloqué (Phase 1 préservé) — read inline via fbDb
  const matchSnap = await getDoc(doc(fbDb, 'matches', chatId));
  if (!matchSnap.exists()) throw new Error('Match non trouvé');
  const match = matchSnap.data() as Match;
  if (!match.chatUnlocked) throw new Error('Chat verrouillé — réserve une activité pour débloquer');

  // Phase 8 SC1 — check credits sender ≥ 1 (defense côté service ; rule renforce)
  const senderSnap = await getDoc(doc(fbDb, 'users', senderId));
  if (!senderSnap.exists()) throw new Error('Utilisateur expéditeur non trouvé');
  const senderData = senderSnap.data();
  const senderCredits = (senderData.credits as number | undefined) ?? 0;
  // Phase 8 SC2 commit 5/6 — leakFlagged pour idempotency L4 escalation (anti re-trigger)
  // 276 — leakFlagged vit dans users/{uid}/prive/compte (repli : ancien champ public).
  let senderPrive: Record<string, unknown> | null = null;
  try {
    const ps = await getDoc(doc(fbDb, 'users', senderId, 'prive', 'compte'));
    senderPrive = ps.exists() ? (ps.data() as Record<string, unknown>) : null;
  } catch (err) {
    console.warn('[sendMessage] prive illisible, repli sur l\'ancien champ', err);
  }
  const senderLeakFlagged = lireAvecRepli<boolean>(senderPrive, senderData, 'leakFlagged') ?? false;
  if (senderCredits < 1) throw new Error('insufficient-credits');

  // Phase 8 SC1 — scan L1 anti-leak (silent log only, doctrine §B)
  const scanL1 = scanMessageL1(text);
  const messageHash = await sha256Hex(text);

  // Phase 8 SC2 — Layer 2 IA refinement (uniquement si L1 ambigu score=0.5, Q4=A doctrine §C)
  let finalScore = scanL1.score;
  let finalMotive: string = scanL1.motive;
  let finalFlagged = scanL1.flagged;

  if (scanL1.score === 0.5) {
    // Phase 8 SC2 hotfix : appel via /api/anti-leak (isolation Genkit server-only).
    // Le helper fait un fetch et retourne la même shape AntiLeakOutput.
    const scanL2 = await callAntiLeakL2API({
      messageContent: text,
      chatId,
      userId: senderId,
    });

    if (scanL2.technicalMotive === 'ai-error') {
      // Q5=A defensive : preserve L1 verdict, log motif technique 'ai-error'
      finalMotive = 'ai-error';
      // finalScore + finalFlagged stay as L1
    } else if (scanL2.flagged) {
      // IA confirme leak → refine motive + score
      finalMotive = 'ai-leak-likely';
      finalScore = scanL2.riskScore;
      finalFlagged = true;
    } else {
      // IA downgrade (false positive L1) → motive 'ai-leak-unlikely'
      finalMotive = 'ai-leak-unlikely';
      finalScore = 0;
      finalFlagged = false;
    }
  }

  // Phase 8 SC2 — read chat.leakBySender[senderId] courant pour compute escalationLevel
  const chatSnap = await getDoc(doc(fbDb, 'chats', chatId));
  const currentLeakCount =
    ((chatSnap.data()?.leakBySender as Record<string, number> | undefined)?.[senderId] ?? 0);
  const newLeakCount = finalFlagged ? currentLeakCount + 1 : currentLeakCount;

  // Phase 8 SC2 — escalation level mapping (doctrine §B L1-L4)
  let escalationLevel: EscalationLevel = 'L0';
  if (finalFlagged) {
    if (newLeakCount === 1) escalationLevel = 'L2';
    else if (newLeakCount === 3) escalationLevel = 'L3';
    else if (newLeakCount >= 5) escalationLevel = 'L4';
    // count ∈ {2, 4} → L0 silent (log seul)
  }

  // Atomic batch : 4 writes potentielles. Atomicité Firestore garantie — si rule
  // rejette n'importe quelle write, le batch entier est rollbacké (cf. SVC7 SC1).
  const batch = writeBatch(fbDb);

  batch.update(doc(fbDb, 'users', senderId), {
    credits: increment(-1),
    updatedAt: serverTimestamp(),
  });

  const scanLogRef = doc(collection(fbDb, 'aiScanLogs'));
  batch.set(scanLogRef, {
    scanLogId: scanLogRef.id,
    chatId,
    senderId,
    score: finalScore,
    motive: finalMotive,
    messageHash,
    createdAt: serverTimestamp(),
  });

  const msgRef = doc(collection(fbDb, 'chats', chatId, 'messages'));
  batch.set(msgRef, {
    messageId: msgRef.id,
    senderId,
    text,
    type: 'text',
    readBy: [senderId],
    createdAt: serverTimestamp(),
  });

  // Phase 8 SC2 — increment chat.leakBySender[senderId] si flagged (rule self-only enforce)
  if (finalFlagged) {
    batch.update(doc(fbDb, 'chats', chatId), {
      [`leakBySender.${senderId}`]: increment(1),
    });
  }

  await batch.commit();

  // Post-batch (cross-collection updates indépendants — best-effort cohérent Phase 7)
  const otherUser = match.userIds.find((id) => id !== senderId) || '';
  try {
    await updateDoc(doc(fbDb, 'chats', chatId), {
      lastMessage: text,
      lastMessageAt: serverTimestamp(),
      [`unreadCount.${otherUser}`]: increment(1),
    });
  } catch (err) {
    console.warn('[sendMessage] update chat.lastMessage failed (non-bloquant)', err);
  }

  // Notification inline (utilise fbDb pour respecter le DI seam test)
  // Phase 9.5 c44 — fix field name `read` → `isRead` (canonical, cohérent
  // avec types/firestore.ts Notification.isRead et tous les autres
  // call-sites webhooks/stripe + invites + partner-request). Avant c44 le
  // NotificationBadge query `where isRead == false` excluait silencieusement
  // ces docs (champ absent) → badge cloche restait vide post-nouveau message.
  // Body enrichi avec senderName pour UX cohérent push notif (ex. "Bassi t'a
  // écrit : ...").
  if (otherUser) {
    const senderName = (senderData.displayName as string | undefined) || 'Quelqu’un';
    const preview = text.length > 60 ? `${text.substring(0, 60)}…` : text;
    try {
      const notifRef = doc(collection(fbDb, 'notifications'));
      await setDoc(notifRef, {
        notificationId: notifRef.id,
        userId: otherUser,
        type: 'message',
        title: 'Nouveau message',
        body: `${senderName} t’a écrit : ${preview}`,
        data: { chatId, matchId: chatId, senderId },
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[sendMessage] notification create failed (non-bloquant)', err);
    }

    // Fix #118 — Fire-and-forget push FCM + email fallback via /api/chat/notify-message.
    // L'endpoint vérifie l'auth (Bearer), confirme l'appartenance au chat, appelle
    // notifyUser (push) puis sendEmail si push échoue. Ne bloque pas la réponse
    // sendMessage : si la chaîne notif casse, le message Firestore est quand même créé
    // (le badge cloche fonctionne via la doc notifications/ écrite plus haut).
    //
    // Pourquoi côté client : sendMessage est appelé depuis le navigateur (web SDK).
    // Côté serveur la chaîne d'appel passerait par une Cloud Function trigger ou
    // un endpoint dédié — on choisit l'endpoint pour rester full Next.js (cohérent
    // c38a/c40 pour /api/match/create-mutual, déjà déployé sans Functions).
    (async () => {
      try {
        if (!auth?.currentUser) return;
        const idToken = await auth.currentUser.getIdToken();
        await fetch('/api/match/create-mutual', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            action: 'notify-message',
            chatId,
            recipientUid: otherUser,
            senderName,
            preview: `${senderName} t'a écrit : ${preview}`,
          }),
          keepalive: true,
        });
      } catch (err) {
        // Best-effort, ne pas bloquer le flux principal
        console.warn('[sendMessage] notify-message fetch failed (non-bloquant)', err);
      }
    })();
  }

  // Phase 8 SC2 commit 5/6 — L4 admin escalation (best-effort, idempotent via senderLeakFlagged)
  // Trigger uniquement quand sender CROISE L4 (pas leakFlagged) → 1 email, 1 audit
  // Pas de re-trigger sur count=6,7,... (sauf si admin reset leakFlagged manuellement)
  if (escalationLevel === 'L4' && !senderLeakFlagged) {
    // 1. Update sender.leakFlagged=true (rule allows owner self-update)
    try {
      // 276 — au nouvel endroit privé (le propriétaire peut le poser, jamais le retirer : règles).
      await setDoc(doc(fbDb, 'users', senderId, 'prive', 'compte'), { leakFlagged: true }, { merge: true });
    } catch (err) {
      console.warn('[sendMessage L4] update leakFlagged failed (non-bloquant)', err);
    }

    // 2. Audit log adminActions/ avec adminId='system' (path b rule Phase 8 SC2)
    try {
      const auditRef = doc(collection(fbDb, 'adminActions'));
      await setDoc(auditRef, {
        actionId: auditRef.id,
        adminId: 'system',
        actionType: 'leak_escalation_l4',
        targetType: 'user',
        targetId: senderId,
        metadata: { chatId, leakCount: newLeakCount, motive: finalMotive },
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[sendMessage L4] adminAction audit failed (non-bloquant)', err);
    }

    // 3. Email admin (best-effort — log-only en absence RESEND_API_KEY/client-side)
    try {
      const adminEmail = process.env.ADMIN_LEAK_EMAIL || 'contact@spordateur.com';
      await sendEmail({
        to: adminEmail,
        templateName: 'leakEscalationAdmin',
        templateData: {
          userId: senderId,
          userName: senderData.displayName as string | undefined,
          chatId,
          leakCount: newLeakCount,
          motiveSummary: finalMotive,
          lastFlaggedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.warn('[sendMessage L4] sendEmail leakEscalationAdmin failed (non-bloquant)', err);
    }
  }

  return {
    messageId: msgRef.id,
    scanScore: finalScore,
    scanFlagged: finalFlagged,
    scanMotive: finalMotive,
    escalationLevel,
    leakCountAfter: newLeakCount,
  };
}

/**
 * BUG #74 — Envoie un message audio.
 *
 * Différences vs sendMessage texte :
 *   - Pas de scan anti-leak (pas de contenu texte à scanner)
 *   - Debit credits selon settings/pricing.chatAudioCost (default 2)
 *   - Message Firestore type='audio' avec audioUrl + durationSec
 *   - URL audio déjà uploadée par le caller (cf. uploadChatAudio.ts)
 *
 * Le caller (UI chat) :
 *   1. Enregistre via MediaRecorder
 *   2. Upload Blob vers Firebase Storage via uploadChatAudio()
 *   3. Appelle sendAudioMessage(chatId, senderId, audioUrl, durationSec, contentType)
 */
export async function sendAudioMessage(
  chatId: string,
  senderId: string,
  audioUrl: string,
  durationSec: number,
  contentType?: string,
): Promise<{ messageId: string }> {
  const fbDb = getChatDb();

  if (!chatId || !senderId || !audioUrl || !Number.isFinite(durationSec) || durationSec < 1) {
    throw new Error('invalid-input');
  }

  // Vérifier que le chat est débloqué
  const matchSnap = await getDoc(doc(fbDb, 'matches', chatId));
  if (!matchSnap.exists()) throw new Error('Match non trouvé');
  const match = matchSnap.data() as Match;
  if (!match.chatUnlocked) throw new Error('Chat verrouillé — réserve une activité pour débloquer');

  // Lit le prix audio depuis settings/pricing (fallback 2)
  let audioCost = 2;
  try {
    const pricingSnap = await getDoc(doc(fbDb, 'settings', 'pricing'));
    if (pricingSnap.exists()) {
      const data = pricingSnap.data();
      if (typeof data.chatAudioCost === 'number' && data.chatAudioCost >= 0) {
        audioCost = data.chatAudioCost;
      }
    }
  } catch {
    // ignore — fallback default
  }

  // Check credits >= cost
  const senderSnap = await getDoc(doc(fbDb, 'users', senderId));
  if (!senderSnap.exists()) throw new Error('Utilisateur expéditeur non trouvé');
  const senderData = senderSnap.data();
  const senderCredits = (senderData.credits as number | undefined) ?? 0;
  if (senderCredits < audioCost) throw new Error('insufficient-credits');

  // Atomic batch : debit credits + create message
  const batch = writeBatch(fbDb);
  batch.update(doc(fbDb, 'users', senderId), {
    credits: increment(-audioCost),
    updatedAt: serverTimestamp(),
  });
  const msgRef = doc(collection(fbDb, 'chats', chatId, 'messages'));
  batch.set(msgRef, {
    messageId: msgRef.id,
    senderId,
    text: '', // pas de texte pour un message audio
    type: 'audio',
    audioUrl,
    audioDurationSec: Math.round(durationSec),
    audioContentType: contentType || null,
    creditsCost: audioCost,
    readBy: [senderId],
    createdAt: serverTimestamp(),
  });
  await batch.commit();

  // Post-batch : update lastMessage + notification (best-effort, non-bloquant)
  const otherUser = match.userIds.find((id) => id !== senderId) || '';
  try {
    await updateDoc(doc(fbDb, 'chats', chatId), {
      lastMessage: '🎙️ Message audio',
      lastMessageAt: serverTimestamp(),
      [`unreadCount.${otherUser}`]: increment(1),
    });
  } catch (err) {
    console.warn('[sendAudioMessage] update chat.lastMessage failed (non-bloquant)', err);
  }
  if (otherUser) {
    const senderName = (senderData.displayName as string | undefined) || 'Quelqu’un';
    const previewAudio = `${senderName} t'a envoyé un message audio (${Math.round(durationSec)}s)`;
    try {
      const notifRef = doc(collection(fbDb, 'notifications'));
      await setDoc(notifRef, {
        notificationId: notifRef.id,
        userId: otherUser,
        type: 'message',
        title: 'Nouveau message vocal',
        body: previewAudio,
        data: { chatId, matchId: chatId, senderId, kind: 'audio' },
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[sendAudioMessage] notification create failed (non-bloquant)', err);
    }

    // Fix #118 — Push FCM + email fallback (cohérent avec sendMessage texte).
    (async () => {
      try {
        if (!auth?.currentUser) return;
        const idToken = await auth.currentUser.getIdToken();
        await fetch('/api/chat/notify-message', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            chatId,
            recipientUid: otherUser,
            senderName,
            preview: previewAudio,
          }),
          keepalive: true,
        });
      } catch (err) {
        console.warn('[sendAudioMessage] notify-message fetch failed (non-bloquant)', err);
      }
    })();
  }

  return { messageId: msgRef.id };
}

export function subscribeToMessages(chatId: string, callback: (messages: ChatMessage[]) => void): Unsubscribe {
  if (!db) throw new Error('Firestore non initialisé');
  const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'));
  // Phase 9.5 c41 — error callback explicite pour surfacer les permission-denied
  // au lieu de laisser le listener s'arrêter silencieusement (cause du "AUCUN
  // message visible" côté participant B). Toujours appeler callback([]) pour
  // permettre au UI de sortir de l'état loading.
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map(d => d.data() as ChatMessage));
    },
    (err) => {
      console.error('[subscribeToMessages] listener error', { chatId, code: err.code, message: err.message });
      callback([]);
    },
  );
}

export async function markMessagesRead(chatId: string, userId: string): Promise<void> {
  await updateDoc(getDocRef('chats', chatId), {
    [`unreadCount.${userId}`]: 0,
  });
}

// ===================== NOTIFICATIONS =====================

export async function createNotification(userId: string, type: string, title: string, body: string, data: Record<string, string> = {}): Promise<void> {
  const ref = doc(getCollection('notifications'));
  await setDoc(ref, {
    notificationId: ref.id,
    userId,
    type,
    title,
    body,
    data,
    isRead: false,
    createdAt: serverTimestamp(),
  });
}

export async function getUserNotifications(userId: string, unreadOnly = false): Promise<Notification[]> {
  let q;
  if (unreadOnly) {
    q = query(getCollection('notifications'), where('userId', '==', userId), where('isRead', '==', false), orderBy('createdAt', 'desc'), limit(50));
  } else {
    q = query(getCollection('notifications'), where('userId', '==', userId), orderBy('createdAt', 'desc'), limit(50));
  }
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Notification);
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await updateDoc(getDocRef('notifications', notificationId), { isRead: true });
}

// ===================== ERROR LOGS (Auto-correction) =====================

export async function logError(data: Omit<ErrorLog, 'logId' | 'resolved' | 'resolvedAt' | 'createdAt'>): Promise<string> {
  const ref = doc(getCollection('errorLogs'));
  await setDoc(ref, {
    ...data,
    logId: ref.id,
    resolved: false,
    resolvedAt: null,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function getUnresolvedErrors(): Promise<ErrorLog[]> {
  const q = query(getCollection('errorLogs'), where('resolved', '==', false), orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as ErrorLog);
}

export async function resolveError(logId: string): Promise<void> {
  await updateDoc(getDocRef('errorLogs', logId), {
    resolved: true,
    resolvedAt: serverTimestamp(),
  });
}

// ===================== ANALYTICS =====================

async function updateAnalyticsOnNewUser(): Promise<void> {
  try {
    const globalRef = getDocRef('analytics', 'global');
    const snap = await getDoc(globalRef);
    if (snap.exists()) {
      await updateDoc(globalRef, { totalUsers: increment(1), lastUpdated: serverTimestamp() });
    } else {
      await setDoc(globalRef, {
        totalRevenue: 0,
        totalUsers: 1,
        totalBookings: 0,
        totalMatches: 0,
        totalPartners: 0,
        totalCreators: 0,
        lastUpdated: serverTimestamp(),
      });
    }

    // Analytics du jour
    const dailyRef = getDocRef('analytics', `daily_${todayString()}`);
    const dailySnap = await getDoc(dailyRef);
    if (dailySnap.exists()) {
      await updateDoc(dailyRef, { newUsers: increment(1) });
    } else {
      await setDoc(dailyRef, {
        date: todayString(),
        revenue: 0, newUsers: 1, bookings: 0, matches: 0,
        creditsPurchased: 0, creditsUsed: 0,
        byCity: {}, bySport: {}, byPartner: {}, byCreator: {}, byPaymentMethod: {},
      });
    }
  } catch (e) {
    console.error('[Analytics] Erreur MAJ user:', e);
  }
}

async function updateAnalyticsOnBooking(data: Omit<Booking, 'bookingId' | 'createdAt' | 'updatedAt'>): Promise<void> {
  try {
    // Global
    await updateDoc(getDocRef('analytics', 'global'), {
      totalBookings: increment(1),
      lastUpdated: serverTimestamp(),
    });

    // Daily
    const dailyRef = getDocRef('analytics', `daily_${todayString()}`);
    const dailySnap = await getDoc(dailyRef);
    if (dailySnap.exists()) {
      await updateDoc(dailyRef, { bookings: increment(1) });
    }
  } catch (e) {
    console.error('[Analytics] Erreur MAJ booking:', e);
  }
}

export async function updateAnalyticsOnPayment(amount: number, paymentMethod: string, city?: string, sport?: string, partnerId?: string, creatorId?: string): Promise<void> {
  try {
    const amountCHF = amount / 100; // Centimes → CHF

    // Global
    const globalRef = getDocRef('analytics', 'global');
    await updateDoc(globalRef, {
      totalRevenue: increment(amountCHF),
      lastUpdated: serverTimestamp(),
    });

    // Daily
    const dailyRef = getDocRef('analytics', `daily_${todayString()}`);
    const dailySnap = await getDoc(dailyRef);

    const updates: Record<string, FieldValue> = {
      revenue: increment(amountCHF),
      creditsPurchased: increment(1),
      [`byPaymentMethod.${paymentMethod}`]: increment(amountCHF),
    };

    if (city) updates[`byCity.${city}.revenue`] = increment(amountCHF);
    if (sport) updates[`bySport.${sport}.revenue`] = increment(amountCHF);
    if (partnerId) updates[`byPartner.${partnerId}.revenue`] = increment(amountCHF);
    if (creatorId) updates[`byCreator.${creatorId}.revenue`] = increment(amountCHF);

    if (dailySnap.exists()) {
      await updateDoc(dailyRef, updates);
    } else {
      await setDoc(dailyRef, {
        date: todayString(),
        revenue: amountCHF, newUsers: 0, bookings: 0, matches: 0,
        creditsPurchased: 1, creditsUsed: 0,
        byCity: city ? { [city]: { revenue: amountCHF, bookings: 0 } } : {},
        bySport: sport ? { [sport]: { revenue: amountCHF, bookings: 0 } } : {},
        byPartner: partnerId ? { [partnerId]: { revenue: amountCHF, bookings: 0 } } : {},
        byCreator: creatorId ? { [creatorId]: { revenue: amountCHF, referrals: 0 } } : {},
        byPaymentMethod: { [paymentMethod]: amountCHF },
      });
    }
  } catch (e) {
    console.error('[Analytics] Erreur MAJ paiement:', e);
  }
}

export async function getAnalyticsGlobal(): Promise<AnalyticsGlobal | null> {
  const snap = await getDoc(getDocRef('analytics', 'global'));
  return snap.exists() ? (snap.data() as AnalyticsGlobal) : null;
}

export async function getAnalyticsDaily(date: string): Promise<AnalyticsDaily | null> {
  const snap = await getDoc(getDocRef('analytics', `daily_${date}`));
  return snap.exists() ? (snap.data() as AnalyticsDaily) : null;
}

/** Écouter les analytics global en temps réel */
export function subscribeToAnalytics(callback: (data: AnalyticsGlobal) => void): Unsubscribe {
  return onSnapshot(getDocRef('analytics', 'global'), (snap) => {
    if (snap.exists()) callback(snap.data() as AnalyticsGlobal);
  });
}

// ===================== ADMIN =====================

export async function getAllUsers(limitCount = 50): Promise<UserProfile[]> {
  const q = query(getCollection('users'), orderBy('createdAt', 'desc'), limit(limitCount));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ ...d.data(), uid: d.id } as UserProfile));
}

export async function getAllTransactions(limitCount = 50): Promise<Transaction[]> {
  const q = query(getCollection('transactions'), orderBy('createdAt', 'desc'), limit(limitCount));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Transaction);
}

export async function getAllBookings(limitCount = 50): Promise<Booking[]> {
  const q = query(getCollection('bookings'), orderBy('createdAt', 'desc'), limit(limitCount));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Booking);
}

export async function getAllPayouts(status?: string): Promise<Payout[]> {
  let q;
  if (status) {
    q = query(getCollection('payouts'), where('status', '==', status), orderBy('createdAt', 'desc'));
  } else {
    q = query(getCollection('payouts'), orderBy('createdAt', 'desc'));
  }
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as Payout);
}

export async function banUser(uid: string): Promise<void> {
  await updateUser(uid, { role: 'user' as const } as Partial<UserProfile>);
  // On pourrait ajouter un champ "banned: true" si nécessaire
}

export async function sendGlobalNotification(title: string, body: string): Promise<void> {
  const users = await getAllUsers(500);
  const batch = writeBatch(db!);

  for (const user of users) {
    const ref = doc(getCollection('notifications'));
    batch.set(ref, {
      notificationId: ref.id,
      userId: user.uid,
      type: 'system',
      title,
      body,
      data: {},
      isRead: false,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

// ===================== SESSIONS =====================
// Phase 2 du système "Dates par Activités" — fonctions PURES uniquement (étape 4.A).
// Les CRUD et bookSession seront ajoutés en étape 4.B.
//
// Convention : les fonctions de cette section sont SANS effet de bord côté Firestore (pures).
// Elles peuvent être appelées côté client (UI countdown live, page détail) ET côté serveur
// (webhook Stripe en Phase 3) sans dépendance à Firebase Admin SDK.

// ----- Inputs interfaces -----

/** Input pour créer une session (4.B). Définie ici pour cohérence du typage. */
export interface CreateSessionInput {
  activityId: string;
  startAt: Date;
  endAt: Date;
  maxParticipants: number;
  /** Si omis : copie depuis activity.defaultPricingTiers. */
  pricingTiers?: PricingTier[];
  /** Si omis : activity.chatOpenOffsetMinutes ?? 120. */
  chatOpenOffsetMinutes?: number;
}

/** Filtres pour getUpcomingSessions / getCompletedSessions (4.B). */
export interface SessionFilters {
  city?: string;
  sport?: string;
  partnerId?: string;
  creatorId?: string;
  /** Défaut 20. */
  limit?: number;
}

/** Input pour bookSession (4.B). paymentIntentId sert de clé d'idempotency. */
export interface BookSessionInput {
  sessionId: string;
  userId: string;
  /** En CHF centimes (cohérent avec Transaction.amount, Stripe unit_amount). */
  amount: number;
  /** Palier actif au moment du paiement (pour traçabilité). */
  tier: PricingTierKind;
  /** Référence Stripe — si un booking existe déjà pour ce paymentIntentId, l'opération est idempotente. */
  paymentIntentId: string;
  /** Optionnel — si la réservation est liée à un match (Phase 6). */
  matchId?: string;
}

// ----- Helpers internes (non exportés) -----

/** Calcule un taux de remplissage (0..) en évitant la division par zéro. */
function computeFillRate(currentParticipants: number, maxParticipants: number): number {
  if (maxParticipants <= 0) return 0;
  return currentParticipants / maxParticipants;
}

// ----- Fonctions pures exportées -----

/**
 * Calcule la fenêtre temporelle du chat à partir d'inputs primitifs.
 * - chatOpenAt = startAt - chatOpenOffsetMinutes
 * - chatCloseAt = endAt
 *
 * Fonction pure, pas d'accès Firestore. Utilisable côté client et serveur.
 */
export function computeChatWindow(
  startAt: Date,
  endAt: Date,
  chatOpenOffsetMinutes: number,
): { chatOpenAt: Timestamp; chatCloseAt: Timestamp } {
  const openAtMs = startAt.getTime() - chatOpenOffsetMinutes * 60_000;
  return {
    chatOpenAt: Timestamp.fromMillis(openAtMs),
    chatCloseAt: Timestamp.fromDate(endAt),
  };
}

/**
 * Détermine la phase actuelle de la fenêtre chat pour une session :
 * - 'before'    : now < chatOpenAt (chat pas encore ouvert)
 * - 'chat-open' : chatOpenAt <= now < startAt (chat ouvert, événement pas commencé)
 * - 'started'   : startAt <= now < chatCloseAt (événement en cours)
 * - 'ended'     : now >= chatCloseAt (chat archivé en lecture seule)
 *
 * Fonction pure.
 */
export function getChatPhase(
  session: Pick<Session, 'chatOpenAt' | 'chatCloseAt' | 'startAt' | 'endAt'>,
  now: Date,
): 'before' | 'chat-open' | 'started' | 'ended' {
  // Phase 9.5 c11.1 hotfix — defensive toMillis pour SSR-sérialisé
  // { seconds, nanoseconds } qui n'a plus la méthode toMillis().
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const readMs = (raw: any): number => {
    if (!raw) return 0;
    if (typeof raw.toMillis === 'function') return raw.toMillis();
    if (typeof raw.seconds === 'number') {
      const nanos = typeof raw.nanoseconds === 'number' ? raw.nanoseconds : 0;
      return raw.seconds * 1000 + Math.floor(nanos / 1_000_000);
    }
    if (raw instanceof Date) return raw.getTime();
    if (typeof raw === 'number') return raw;
    return 0;
  };
  const nowMs = now.getTime();
  const openAtMs = readMs(session.chatOpenAt);
  const startAtMs = readMs(session.startAt);
  const closeAtMs = readMs(session.chatCloseAt);

  if (nowMs < openAtMs) return 'before';
  if (nowMs < startAtMs) return 'chat-open';
  if (nowMs < closeAtMs) return 'started';
  return 'ended';
}

/**
 * Renvoie true si la session est encore réservable :
 * - status est 'scheduled' ou 'open'
 * - currentParticipants < maxParticipants
 * - startAt > now (événement futur)
 *
 * Fonction pure.
 */
export function isSessionBookable(session: Session, now: Date): boolean {
  const isOpenStatus = session.status === 'scheduled' || session.status === 'open';
  const hasRoom = session.currentParticipants < session.maxParticipants;
  const isFuture = session.startAt.toMillis() > now.getTime();
  return isOpenStatus && hasRoom && isFuture;
}

/**
 * Calcule le palier de prix ACTIF pour une session à un instant T.
 *
 * Logique :
 * - Le palier actif est le PLUS HAUT (rang : early < standard < last_minute) dont AU MOINS
 *   UNE des deux conditions est satisfaite (temps OU remplissage). Si aucune n'est satisfaite,
 *   le palier 'early' s'applique par défaut.
 * - Condition temporelle : minutesUntilStart <= activateMinutesBeforeStart (inclusif).
 * - Condition remplissage : fillRate >= activateAtFillRate (inclusif).
 * - Si activateMinutesBeforeStart est null, la condition temporelle ne se déclenche jamais.
 * - Si activateAtFillRate est null, la condition remplissage ne se déclenche jamais.
 *
 * Edge cases :
 * - pricingTiers vide → tier='early', price=0
 * - pricingTiers sans 'early' → fallback price=0 (pas de prix early trouvé)
 * - maxParticipants=0 → fillRate=0 (pas de division par zéro)
 * - now > startAt → minutesUntilStart négatif → tous les paliers temporels déclenchent
 * - currentParticipants > maxParticipants → fillRate > 1.0 → palier 'last_minute' déclenché
 *
 * Fonction pure, idempotente, sans accès Firestore.
 *
 * @param session La session à analyser.
 * @param now Date courante (injectée pour faciliter les tests).
 * @param currentParticipantsOverride Optionnel — surcharge le compteur de la session
 *   (utile pour calculer le tier APRÈS un nouvel ajout, sans avoir à muter la session).
 *
 * @returns
 *   - tier : kind du palier actif ('early' | 'standard' | 'last_minute')
 *   - price : prix en CHF centimes du palier actif
 *   - passedTiers : kinds des paliers de rang inférieur (utiles pour UI : prix barrés)
 */
export function computePricingTier(
  session: Session,
  now: Date,
  currentParticipantsOverride?: number,
): { tier: PricingTierKind; price: number; passedTiers: PricingTierKind[] } {
  const tiers = session.pricingTiers || [];
  const rank: Record<PricingTierKind, number> = { early: 0, standard: 1, last_minute: 2 };

  // Default fallback : 'early' avec price = prix du tier 'early' s'il existe, sinon 0.
  const earlyTier = tiers.find((t) => t.kind === 'early');
  let activeTier: PricingTierKind = 'early';
  let activePrice: number = earlyTier?.price ?? 0;

  // Calculs de contexte (temps et remplissage).
  const minutesUntilStart = (session.startAt.toMillis() - now.getTime()) / 60_000;
  const participants = currentParticipantsOverride ?? session.currentParticipants;
  const fillRate = computeFillRate(participants, session.maxParticipants);

  // Parcours des paliers par rang croissant ; le DERNIER triggered devient l'actif (= le plus haut).
  const sortedTiers = [...tiers].sort((a, b) => rank[a.kind] - rank[b.kind]);
  for (const tier of sortedTiers) {
    const timeTriggers =
      tier.activateMinutesBeforeStart !== null &&
      minutesUntilStart <= tier.activateMinutesBeforeStart;
    const fillTriggers =
      tier.activateAtFillRate !== null && fillRate >= tier.activateAtFillRate;

    if (timeTriggers || fillTriggers) {
      activeTier = tier.kind;
      activePrice = tier.price;
    }
  }

  // passedTiers = tous les kinds de rang inférieur au tier actif (pour UI : prix barrés).
  const activeRank = rank[activeTier];
  const allKinds: PricingTierKind[] = ['early', 'standard', 'last_minute'];
  const passedTiers = allKinds.filter((k) => rank[k] < activeRank);

  return { tier: activeTier, price: activePrice, passedTiers };
}

// ----- Test seam (étape 4.B) -----
// Pour permettre aux tests d'intégration emulator d'injecter un Firestore alternatif.
// En prod, ce override reste null et les fonctions utilisent la `db` globale de @/lib/firebase.

let _sessionsDbOverride: Firestore | null = null;

/**
 * @internal — utilisé UNIQUEMENT par les tests pour injecter un Firestore
 * connecté à l'emulator (cf. tests/sessions-integration.test.ts).
 * Ne JAMAIS appeler depuis le code de production.
 */
export function __setSessionsDbForTesting(testDb: Firestore | null): void {
  _sessionsDbOverride = testDb;
}

/** Récupère le Firestore actif pour les fonctions Sessions (test override OU prod global). */
function getSessionsDb(): Firestore {
  const fbDb = _sessionsDbOverride ?? db;
  if (!fbDb) throw new Error('Firestore non initialisé');
  return fbDb;
}

// ----- CRUD Sessions -----

/**
 * Phase 9.5 c29a BUG EE — Fallback automatique des 3 paliers de prix.
 *
 * Fonction PURE qui dérive 3 PricingTier à partir d'un prix unique (le Activity.price
 * vitrine /activities, en CHF entier). Utilisé par createSession() quand ni l'input
 * ni activity.defaultPricingTiers ne fournissent de tiers, pour éviter le bug où
 * /sessions/{id} affichait tous les paliers à 0 CHF.
 *
 * Multiplicateurs : Early Bird -20%, Standard base, Last Minute +20%.
 * Triggers : Early dès la création (7j avant + 0% fill),
 *            Standard à 24h avant OU 50% rempli,
 *            Last Minute à 1h avant OU 90% rempli.
 * Unité : Activity.price est en CHF entier ; PricingTier.price en CHF centimes.
 *
 * @param activityPriceCHF — prix vitrine en CHF entier (ex: 10 pour "10 CHF")
 * @returns 3 PricingTier (early/standard/last_minute) en centimes, prêts à stocker.
 */
export function computeFallbackTiers(activityPriceCHF: number): PricingTier[] {
  const baseCentimes = Math.round(activityPriceCHF * 100);
  return [
    {
      kind: 'early',
      price: Math.round(baseCentimes * 0.8),
      activateMinutesBeforeStart: 10080, // 7 jours
      activateAtFillRate: 0,
    },
    {
      kind: 'standard',
      price: baseCentimes,
      activateMinutesBeforeStart: 1440, // 24 heures
      activateAtFillRate: 0.5,
    },
    {
      kind: 'last_minute',
      price: Math.round(baseCentimes * 1.2),
      activateMinutesBeforeStart: 60, // 1 heure
      activateAtFillRate: 0.9,
    },
  ];
}

/**
 * Crée une nouvelle session datée à partir d'une activity template.
 *
 * Comportement (Phase 9.5 c29a BUG EE — ajout du fallback automatique) :
 * 1. Lit l'activity (doit exister) pour récupérer partnerId, createdBy, sport, title, city,
 *    defaultPricingTiers, chatOpenOffsetMinutes.
 * 2. Résout les pricingTiers selon cette priorité :
 *    a. input.pricingTiers si fourni (non vide)
 *    b. activity.defaultPricingTiers si configuré (non vide)
 *    c. computeFallbackTiers(activity.price) — fallback automatique, log un warn
 *    d. throw si activity.price <= 0 (activité sans prix → pas de fallback possible)
 * 3. Calcule chatOpenAt et chatCloseAt depuis input.startAt/endAt et l'offset.
 * 4. Initialise currentTier='early', currentPrice = (tier early)?.price ?? 0.
 * 5. status='scheduled' à la création (l'admin / partner publiera ensuite à 'open').
 *
 * Permission Firestore : l'appelant doit être le partnerId de l'activity, ou admin.
 *
 * @returns sessionId de la session créée.
 * @throws si activity introuvable, si activity.price <= 0 sans tiers définis, si rules denied.
 */
export async function createSession(input: CreateSessionInput): Promise<string> {
  const fbDb = getSessionsDb();

  // 1. Lire l'activity
  const activitySnap = await getDoc(doc(fbDb, 'activities', input.activityId));
  if (!activitySnap.exists()) throw new Error('Activity introuvable');
  const activity = activitySnap.data() as Activity;

  // 2. Résoudre les pricingTiers selon la priorité (input > default > fallback)
  let pricingTiers: PricingTier[] | undefined;
  if (input.pricingTiers && input.pricingTiers.length > 0) {
    pricingTiers = input.pricingTiers;
  } else if (activity.defaultPricingTiers && activity.defaultPricingTiers.length > 0) {
    pricingTiers = activity.defaultPricingTiers;
  } else {
    // Fallback automatique basé sur activity.price (vitrine /activities).
    if (!activity.price || activity.price <= 0) {
      throw new Error(
        `Cannot create session: activity ${input.activityId} has no price (${activity.price}) and no defaultPricingTiers`,
      );
    }
    pricingTiers = computeFallbackTiers(activity.price);
    console.warn(
      `[createSession] No tiers configured for activity ${input.activityId}, using auto-fallback (80/100/120% of base price ${activity.price} CHF)`,
    );
  }
  if (!pricingTiers || pricingTiers.length === 0) {
    throw new Error('Pas de pricingTiers disponibles (ni input.pricingTiers ni activity.defaultPricingTiers ni fallback)');
  }

  // 3. Calculer la fenêtre chat
  const chatOpenOffsetMinutes = input.chatOpenOffsetMinutes ?? activity.chatOpenOffsetMinutes ?? 120;
  const { chatOpenAt, chatCloseAt } = computeChatWindow(input.startAt, input.endAt, chatOpenOffsetMinutes);

  // 4. Initialiser le palier actif
  const earlyTier = pricingTiers.find((t) => t.kind === 'early');
  const initialPrice = earlyTier?.price ?? 0;

  // 5. Créer le doc
  const ref = doc(collection(fbDb, 'sessions'));
  const sessionData: Session = {
    sessionId: ref.id,
    activityId: input.activityId,
    partnerId: activity.partnerId,
    creatorId: activity.createdBy, // l'auteur de l'activity = creator (peut être affiné Phase 5+)
    sport: activity.sport,
    title: activity.title,
    city: activity.city,
    startAt: Timestamp.fromDate(input.startAt),
    endAt: Timestamp.fromDate(input.endAt),
    chatOpenAt,
    chatCloseAt,
    maxParticipants: input.maxParticipants,
    currentParticipants: 0,
    pricingTiers,
    currentTier: 'early',
    currentPrice: initialPrice,
    status: 'scheduled',
    createdBy: activity.partnerId,
    createdAt: serverTimestamp() as unknown as Timestamp,
    updatedAt: serverTimestamp() as unknown as Timestamp,
  };

  await setDoc(ref, sessionData);
  return ref.id;
}

/** Lecture one-shot d'une session par ID. Retourne null si absente. */
export async function getSession(sessionId: string): Promise<Session | null> {
  const fbDb = getSessionsDb();
  const snap = await getDoc(doc(fbDb, 'sessions', sessionId));
  return snap.exists() ? (snap.data() as Session) : null;
}

// Phase 9.5 c9.1 — getBookingAdmin (Admin SDK SSR helper) déplacé dans
// src/services/firestore-admin.ts pour éviter de pull firebase-admin dans le
// bundle client via la chaîne AuthContext → services/firestore (webpack
// fails sur fs/net Node-only modules).

/**
 * Subscribe en temps réel à une session (pour la page détail avec countdown live).
 * Retourne la fonction unsubscribe. Le callback reçoit null si le doc est supprimé.
 */
export function subscribeToSession(
  sessionId: string,
  callback: (session: Session | null) => void,
): Unsubscribe {
  const fbDb = getSessionsDb();
  return onSnapshot(doc(fbDb, 'sessions', sessionId), (snap) => {
    callback(snap.exists() ? (snap.data() as Session) : null);
  });
}

/**
 * Liste paginée des sessions à venir (status in ['scheduled', 'open']) triées par startAt ASC.
 * Filtres optionnels : ville, sport, partnerId, creatorId.
 *
 * Pattern fallback : si l'index composite n'est pas encore déployé en prod, on retombe sur
 * une requête sans orderBy + tri client-side (cf. getUserMatches).
 */
export async function getUpcomingSessions(filters?: SessionFilters): Promise<Session[]> {
  const fbDb = getSessionsDb();
  const lim = filters?.limit ?? 20;

  const buildBaseQuery = (withOrderBy: boolean) => {
    const conditions: ReturnType<typeof where>[] = [where('status', 'in', ['scheduled', 'open'])];
    if (filters?.sport) conditions.push(where('sport', '==', filters.sport));
    if (filters?.city) conditions.push(where('city', '==', filters.city));
    if (filters?.partnerId) conditions.push(where('partnerId', '==', filters.partnerId));
    if (filters?.creatorId) conditions.push(where('creatorId', '==', filters.creatorId));

    if (withOrderBy) {
      return query(collection(fbDb, 'sessions'), ...conditions, orderBy('startAt', 'asc'), limit(lim));
    }
    return query(collection(fbDb, 'sessions'), ...conditions, limit(lim * 3));
  };

  try {
    const snap = await getDocs(buildBaseQuery(true));
    return snap.docs.map((d) => d.data() as Session);
  } catch (err) {
    console.warn('[getUpcomingSessions] Index pas prêt, fallback sans orderBy:', err);
    try {
      const snap = await getDocs(buildBaseQuery(false));
      const sessions = snap.docs.map((d) => d.data() as Session);
      sessions.sort((a, b) => a.startAt.toMillis() - b.startAt.toMillis());
      return sessions.slice(0, lim);
    } catch (err2) {
      console.error('[getUpcomingSessions] Fallback échoué:', err2);
      return [];
    }
  }
}

/**
 * Phase 9 SC1 c3/5 — Récupère la prochaine session future pour une activity.
 *
 * Utilisé par /activities/[id] page Server Component pour résoudre
 * `nextSessionId` à passer à `<ActivityInviteSection>` (wire InviteButton SC4).
 *
 * Query : sessions where activityId=X AND startAt > now ORDER BY startAt ASC LIMIT 1.
 * Fallback : si l'index composite n'est pas encore déployé, query sans orderBy +
 * tri client-side (cohérent pattern getUpcomingSessions).
 */
export async function getNextFutureSessionForActivity(
  activityId: string,
): Promise<Session | null> {
  if (!activityId) return null;
  const fbDb = getSessionsDb();
  const nowTs = Timestamp.fromMillis(Date.now());

  try {
    const q = query(
      collection(fbDb, 'sessions'),
      where('activityId', '==', activityId),
      where('startAt', '>', nowTs),
      orderBy('startAt', 'asc'),
      limit(1),
    );
    const snap = await getDocs(q);
    return snap.empty ? null : (snap.docs[0].data() as Session);
  } catch (err) {
    console.warn('[getNextFutureSessionForActivity] Index pas prêt, fallback:', err);
    try {
      const q2 = query(
        collection(fbDb, 'sessions'),
        where('activityId', '==', activityId),
        limit(20),
      );
      const snap = await getDocs(q2);
      const nowMs = Date.now();
      const futures = snap.docs
        .map((d) => d.data() as Session)
        .filter((s) => s.startAt && s.startAt.toMillis() > nowMs);
      if (futures.length === 0) return null;
      futures.sort((a, b) => a.startAt.toMillis() - b.startAt.toMillis());
      return futures[0];
    } catch (err2) {
      console.error('[getNextFutureSessionForActivity] Fallback échoué:', err2);
      return null;
    }
  }
}

/**
 * Liste des sessions terminées (status='completed'), triées par endAt DESC.
 * Pour la section "Ils l'ont vécu" (social proof).
 *
 * Note : Phase 1 n'a pas d'index `(status, endAt DESC)` ; on fait une requête sur status seule
 * + tri client-side. Acceptable tant qu'on n'a pas trop de sessions completed.
 */
export async function getCompletedSessions(filters?: {
  limit?: number;
  sport?: string;
  city?: string;
}): Promise<Session[]> {
  const fbDb = getSessionsDb();
  const lim = filters?.limit ?? 20;

  try {
    const conditions: ReturnType<typeof where>[] = [where('status', '==', 'completed')];
    if (filters?.sport) conditions.push(where('sport', '==', filters.sport));
    if (filters?.city) conditions.push(where('city', '==', filters.city));

    const q = query(collection(fbDb, 'sessions'), ...conditions, limit(lim * 3));
    const snap = await getDocs(q);
    const sessions = snap.docs.map((d) => d.data() as Session);
    sessions.sort((a, b) => b.endAt.toMillis() - a.endAt.toMillis());
    return sessions.slice(0, lim);
  } catch (err) {
    console.error('[getCompletedSessions] Erreur:', err);
    return [];
  }
}

/** Sessions d'une activity spécifique, triées par startAt ASC. */
export async function getSessionsByActivity(activityId: string): Promise<Session[]> {
  const fbDb = getSessionsDb();

  try {
    const q = query(
      collection(fbDb, 'sessions'),
      where('activityId', '==', activityId),
      orderBy('startAt', 'asc'),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Session);
  } catch (err) {
    console.warn('[getSessionsByActivity] Index pas prêt, fallback:', err);
    try {
      const q = query(collection(fbDb, 'sessions'), where('activityId', '==', activityId));
      const snap = await getDocs(q);
      const sessions = snap.docs.map((d) => d.data() as Session);
      sessions.sort((a, b) => a.startAt.toMillis() - b.startAt.toMillis());
      return sessions;
    } catch (err2) {
      console.error('[getSessionsByActivity] Fallback échoué:', err2);
      return [];
    }
  }
}

// ----- Update partiel (Phase 6 anti-cheat V7) -----

/**
 * Update partiel d'une session avec validation anti-cheat.
 *
 * À utiliser obligatoirement Phase 7+ par tout code serveur qui mute une session
 * (admin UI, partner dashboard, etc.). NE remplace PAS bookSession (qui a sa propre tx
 * pour gérer currentParticipants).
 *
 * Validations actuelles (Phase 6 chantiers B + C) :
 * - V7 (chantier B) : maxParticipants (si présent dans updates) ≥ session.currentParticipants actuel.
 * - V9 (chantier C) : pricingTiers immuable dès currentParticipants > 0 (équité bookers déjà engagés).
 *
 * Validations FUTURES (Phase 8) :
 * - status downgrade prevention (e.g. 'completed' → 'open' interdit)
 * - startAt ne peut pas devenir < now sur session active
 *
 * Champs explicitement exclus du Pick<> (réservés webhook Stripe Phase 3 + cron Phase 6) :
 * - currentParticipants, currentTier, currentPrice
 *
 * Defense en 2 couches : si appelé côté client, les rules Phase 6
 * (validMaxParticipantsUpdate) bloqueront aussi un downgrade illégitime.
 *
 * @param sessionId  ID de la session à updater
 * @param updates    Champs à modifier (Partial). Server-managed fields excluded by type.
 * @throws Error('session-not-found') si la session n'existe pas
 * @throws Error('maxParticipants-cannot-be-below-currentParticipants') avec err.cause
 *         { attempted, current, sessionId } pour debug admin Phase 7+
 * @throws Error('pricingTiers-frozen-after-first-booking') avec err.cause
 *         { sessionId, currentParticipants, attempted } si V9 violé
 */
export async function updateSession(
  sessionId: string,
  updates: Partial<Pick<
    Session,
    | 'maxParticipants'
    | 'status'
    | 'pricingTiers'
    | 'startAt'
    | 'endAt'
    | 'chatOpenAt'
    | 'chatCloseAt'
    | 'title'
    | 'sport'
    | 'city'
  >>,
): Promise<void> {
  const fbDb = getSessionsDb();
  const ref = doc(fbDb, 'sessions', sessionId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('session-not-found');
  }
  const session = snap.data() as Session;

  // V7 guard : downgrade strict bloqué (égalité OK = ferme aux nouvelles bookings)
  if (
    updates.maxParticipants !== undefined &&
    updates.maxParticipants < session.currentParticipants
  ) {
    throw new Error('maxParticipants-cannot-be-below-currentParticipants', {
      cause: {
        attempted: updates.maxParticipants,
        current: session.currentParticipants,
        sessionId,
      },
    });
  }

  // V9 guard : pricingTiers immuables après le 1er booking (équité bookers déjà engagés).
  // Comparison method = présence simple dans updates (cohérent V7) — caller doit ne pas inclure
  // le field s'il ne veut rien changer. Bloque modif, ajout, retrait, et tableau vide.
  if (
    updates.pricingTiers !== undefined &&
    session.currentParticipants > 0
  ) {
    throw new Error('pricingTiers-frozen-after-first-booking', {
      cause: {
        sessionId,
        currentParticipants: session.currentParticipants,
        attempted: updates.pricingTiers,
      },
    });
  }

  // Defensive runtime filter — TypeScript Pick<> exclut déjà les server-managed fields,
  // mais des callers JS (ou `as any`) pourraient bypasser. Filter no-op si TS respecté.
  // Spread inline cohérent avec pattern updateUser/updateActivity du fichier (pas de cast `any`).
  const SERVER_MANAGED = ['currentParticipants', 'currentTier', 'currentPrice'] as const;
  const filteredUpdates = Object.fromEntries(
    Object.entries(updates).filter(([k]) => !SERVER_MANAGED.includes(k as never)),
  );

  await updateDoc(ref, { ...filteredUpdates, updatedAt: serverTimestamp() });
}

// ----- Réservation transactionnelle -----

/**
 * Crée un booking + incrémente atomiquement currentParticipants + recompute tier/price/status.
 *
 * Comportement :
 * 1. IDEMPOTENCY (hors transaction) — si un booking existe déjà pour le même paymentIntentId,
 *    retourne son ID sans rien créer. C'est la clé pour gérer les retries de webhook Stripe.
 * 2. TRANSACTION atomique :
 *    a. Lit la session (re-vérifie disponibilité)
 *    b. Vérifie isSessionBookable → throw si non
 *    c. Re-calcule le tier serveur pour cohérence (warning seulement, pas blocking)
 *    d. Crée le booking avec sessionId, paymentIntentId, tier, amount
 *    e. Incrémente session.currentParticipants
 *    f. Recompute currentTier/currentPrice avec le nouveau count
 *    g. Si max atteint → status='full', sinon 'open'
 *    h. Si matchId fourni → débloque match.chatUnlocked + lie match.sessionId
 * 3. POST-COMMIT (best effort, hors transaction) — notification au booker.
 *
 * IMPORTANT (cf. risque H.3 du plan Phase 2) :
 * Cette fonction est destinée à être appelée CÔTÉ SERVEUR (webhook Stripe Phase 3 via Admin SDK qui
 * bypass les rules). Côté client en prod, les rules de Phase 1 protègent currentParticipants/currentTier/
 * currentPrice contre les writes non-server → la transaction échouera avec "permission-denied".
 * Utilisée tel quel en client uniquement pour les tests emulator (où on désactive les rules).
 *
 * @returns bookingId créé (ou bookingId existant si idempotency hit).
 * @throws "Session introuvable" | "Session non réservable (status=..., x/y)" | erreur transaction Firestore.
 */
export async function bookSession(input: BookSessionInput): Promise<string> {
  const fbDb = getSessionsDb();

  // 1. Idempotency check (hors transaction)
  const existing = await getDocs(
    query(
      collection(fbDb, 'bookings'),
      where('paymentIntentId', '==', input.paymentIntentId),
      limit(1),
    ),
  );
  if (!existing.empty) return existing.docs[0].id;

  // Phase 9 SC6 c2/4 — Audience enforcement (Q3=A + Q4=A hard enforcement).
  // Pre-tx check : load activity.audienceType + user.gender → assertCanBookActivity.
  // Throws AudienceError 'gender-required' (user manque gender) ou 'gender-mismatch'
  // (gender ne match pas restricting audience). Caller mappe HTTP 412 (precondition-failed).
  const sessionDocSnap = await getDoc(doc(fbDb, 'sessions', input.sessionId));
  if (sessionDocSnap.exists()) {
    const sessionPreCheck = sessionDocSnap.data() as Session;
    const activitySnap = await getDoc(doc(fbDb, 'activities', sessionPreCheck.activityId));
    if (activitySnap.exists()) {
      const activity = activitySnap.data() as Activity;
      if (activity.audienceType && activity.audienceType !== 'all') {
        const userSnap = await getDoc(doc(fbDb, 'users', input.userId));
        const userProfile = userSnap.exists() ? (userSnap.data() as UserProfile) : null;
        const { assertCanBookActivity } = await import('@/lib/audience');
        assertCanBookActivity(userProfile?.gender, activity.audienceType);
      }
    }
  }

  // 2. Transaction atomique
  const bookingId = await runTransaction(fbDb, async (tx) => {
    const sessionRef = doc(fbDb, 'sessions', input.sessionId);
    const sessionSnap = await tx.get(sessionRef);
    if (!sessionSnap.exists()) throw new Error('Session introuvable');

    const session = sessionSnap.data() as Session;
    const now = new Date();

    // Vérifier que la session est encore réservable
    if (!isSessionBookable(session, now)) {
      throw new Error(
        `Session non réservable (status=${session.status}, ${session.currentParticipants}/${session.maxParticipants})`,
      );
    }

    // Re-vérification de cohérence tier (warning seulement — on respecte input)
    const computed = computePricingTier(session, now);
    if (computed.tier !== input.tier || computed.price !== input.amount) {
      console.warn(
        `[bookSession] Tier mismatch: input=(${input.tier}, ${input.amount}) computed=(${computed.tier}, ${computed.price}). Using input.`,
      );
    }

    // Créer le booking
    const bookingRef = doc(collection(fbDb, 'bookings'));
    const bookingData: Booking = {
      bookingId: bookingRef.id,
      userId: input.userId,
      userName: '',
      matchId: input.matchId || '',
      activityId: session.activityId,
      partnerId: session.partnerId,
      sport: session.sport,
      ticketType: 'solo',
      sessionDate: session.startAt,
      status: 'confirmed',
      transactionId: '',
      amount: input.amount,
      currency: 'CHF',
      creditsUsed: 0,
      sessionId: input.sessionId,
      paymentIntentId: input.paymentIntentId,
      tier: input.tier,
      createdAt: serverTimestamp() as unknown as Timestamp,
      updatedAt: serverTimestamp() as unknown as Timestamp,
    };
    tx.set(bookingRef, bookingData);

    // Incrémenter currentParticipants + recompute tier/price/status
    const newParticipants = session.currentParticipants + 1;
    const { tier: newTier, price: newPrice } = computePricingTier(session, now, newParticipants);
    const newStatus: SessionStatus = newParticipants >= session.maxParticipants ? 'full' : 'open';

    tx.update(sessionRef, {
      currentParticipants: newParticipants,
      currentTier: newTier,
      currentPrice: newPrice,
      status: newStatus,
      updatedAt: serverTimestamp(),
    });

    // Match chat unlock (si lié)
    if (input.matchId) {
      tx.update(doc(fbDb, 'matches', input.matchId), {
        chatUnlocked: true,
        sessionId: input.sessionId,
      });
    }

    return bookingRef.id;
  });

  // 3. Post-commit (best effort) — utilise la fonction globale createNotification
  //    qui passe par la `db` standard et non le test seam ; en tests on accepte que ça échoue silencieusement.
  try {
    await createNotification(
      input.userId,
      'booking',
      'Réservation confirmée',
      'Votre Sport Date est confirmé.',
      { bookingId, sessionId: input.sessionId },
    );
  } catch {
    /* silent — best effort */
  }

  return bookingId;
}
