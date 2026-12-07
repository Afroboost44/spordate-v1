"use client";

import { deciderAccesPartenaire } from '@/lib/partner/decisionAcces';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Building, Lock, Loader2, CheckCircle, AlertTriangle,
  CreditCard, ShieldAlert, ArrowLeft, Eye, EyeOff
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { auth, isFirebaseConfigured, db } from '@/lib/firebase';
import { signInWithEmailAndPassword, sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { collection, query, where, getDocs, limit, doc, setDoc, serverTimestamp, GeoPoint } from 'firebase/firestore';
import { SpordateurLogo } from '@/components/SpordateurLogo';
import { useLanguage } from '@/context/LanguageContext';

type PartnerStatus = 'loading' | 'no_partner' | 'needs_payment' | 'pending_approval' | 'active' | 'cancelled' | 'refused';

export default function PartnerLoginPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [view, setView] = useState<'login' | 'forgot' | 'status'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [partnerStatus, setPartnerStatus] = useState<PartnerStatus>('loading');
  const [partnerName, setPartnerName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      if (!auth || !isFirebaseConfigured || !db) throw new Error(t('partner_login_err_firebase_not_configured'));

      let userCred;
      try {
        // Try sign in first
        userCred = await signInWithEmailAndPassword(auth, email, password);
      } catch (signInErr: any) {
        if (signInErr.code === 'auth/user-not-found' || signInErr.code === 'auth/invalid-credential') {
          // Account doesn't exist — create it automatically
          try {
            userCred = await createUserWithEmailAndPassword(auth, email, password);
            await updateProfile(userCred.user, { displayName: email.split('@')[0] });
          } catch (createErr: any) {
            if (createErr.code === 'auth/email-already-in-use') {
              setError(t('partner_login_err_wrong_password_try_reset'));
            } else if (createErr.code === 'auth/weak-password') {
              setError(t('partner_login_err_weak_password'));
            } else {
              setError(createErr.message || t('partner_login_err_connection'));
            }
            setIsLoading(false);
            return;
          }
        } else if (signInErr.code === 'auth/wrong-password') {
          setError(t('partner_login_err_wrong_password'));
          setIsLoading(false);
          return;
        } else if (signInErr.code === 'auth/too-many-requests') {
          setError(t('partner_login_err_too_many_attempts'));
          setIsLoading(false);
          return;
        } else {
          throw signInErr;
        }
      }

      // Check if partner doc exists, auto-create if not
      const userEmail = userCred!.user.email || email;
      const partnerQ = query(collection(db, 'partners'), where('email', '==', userEmail), limit(1));
      const partnerSnap = await getDocs(partnerQ);

      if (partnerSnap.empty) {
        // SÉCURITÉ (041) : la connexion ne crée plus qu'une fiche EN ATTENTE. « Actif » et « approuvé » ne viennent
        // que du serveur (paiement Stripe vérifié, validation ou accès offert par l'administrateur) ; les règles
        // Firestore refusent désormais ces champs écrits par le navigateur.
        await creerPartenaireEnAttente(userCred!.user.uid, userCred!.user.displayName || '', userEmail);
      }

      await checkPartnerAndRedirect(userEmail);
    } catch (err: any) {
      console.error('[Partner Login]', err);
      setError(err.message || t('partner_login_err_generic'));
      setIsLoading(false);
    }
  };

  // SÉCURITÉ (041) — une fiche partenaire EN ATTENTE DE PAIEMENT : aucun champ de droit n'est écrit ici
  // (ni statut « active », ni approbation, ni frais, ni date de fin). Le profil utilisateur reste un compte ordinaire.
  const creerPartenaireEnAttente = async (uid: string, nom: string, userEmail: string) => {
    if (!db) throw new Error(t('partner_login_err_firestore_not_initialized'));
    const partnerId = `partner-${uid}`;
    await setDoc(doc(db, 'partners', partnerId), {
      partnerId,
      name: nom || userEmail.split('@')[0],
      email: userEmail,
      phone: '', address: '', city: '', canton: '',
      geoPoint: new GeoPoint(0, 0),
      type: 'studio', description: '', logo: '', images: [],
      status: 'pending_payment',
      subscriptionStatus: 'trial', subscriptionEnd: null,
      promoCode: '', referralId: '',
      isApproved: false, isActive: false,
      totalBookings: 0, totalRevenue: 0, rating: 0, reviewCount: 0,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid), {
      uid, displayName: nom, email: userEmail, city: '',
      isPremium: false, credits: 0, createdAt: serverTimestamp(),
    }, { merge: true });
  };

  // Check partner status after auth (shared by email + Google login)
  const checkPartnerAndRedirect = async (userEmail: string) => {
    if (!db) throw new Error(t('partner_login_err_firestore_not_initialized'));
    const partnerQ = query(collection(db, 'partners'), where('email', '==', userEmail), limit(1));
    const partnerSnap = await getDocs(partnerQ);

    if (partnerSnap.empty) {
      setPartnerStatus('no_partner');
      setView('status');
      setIsLoading(false);
      return;
    }

    const partner = partnerSnap.docs[0].data();
    setPartnerName(partner.name || '');
    const subStatus = partner.subscriptionStatus;

    if (subStatus === 'trial' || subStatus === 'expired') {
      setPartnerStatus('needs_payment');
      setView('status');
      setIsLoading(false);
      return;
    }
    if (subStatus === 'cancelled') {
      setPartnerStatus('cancelled');
      setView('status');
      setIsLoading(false);
      return;
    }
    if (!partner.isApproved) {
      setPartnerStatus('pending_approval');
      setView('status');
      setIsLoading(false);
      return;
    }

    // Dernière vérification, la même que le serveur (date de fin comprise) : un abonnement arrivé à échéance voit
    // l'écran « Abonnement requis », au lieu d'être renvoyé sans explication vers le formulaire de connexion.
    const decision = deciderAccesPartenaire(partner as Record<string, unknown>, Date.now());
    if (!decision.ok) {
      setPartnerStatus(decision.raison === 'resilie' ? 'cancelled' : decision.raison === 'en_attente_de_validation' ? 'pending_approval' : 'needs_payment');
      setView('status');
      setIsLoading(false);
      return;
    }

    router.push('/partner/dashboard');
  };

  const handleGoogleLogin = async () => {
    setError('');
    setIsLoading(true);
    try {
      if (!auth || !isFirebaseConfigured || !db) throw new Error(t('partner_login_err_firebase_not_configured'));
      const provider = new GoogleAuthProvider();
      // Phase 9.5 c22 BUG T — force account selector (UX multi-comptes)
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      const userEmail = user.email;
      if (!userEmail) throw new Error(t('partner_login_err_email_unavailable'));

      // Check if partner doc exists
      const partnerQ = query(collection(db, 'partners'), where('email', '==', userEmail), limit(1));
      const partnerSnap = await getDocs(partnerQ);

      if (partnerSnap.empty) {
        // SÉCURITÉ (041) : même règle que la connexion par e-mail — une fiche EN ATTENTE, jamais active ni approuvée.
        await creerPartenaireEnAttente(user.uid, user.displayName || '', userEmail);
      }

      await checkPartnerAndRedirect(userEmail);
    } catch (err: any) {
      console.error('[Partner Google Login]', err);
      if (err.code === 'auth/popup-closed-by-user') {
        // User closed the popup, do nothing
      } else {
        setError(err.message || t('partner_login_err_google_connection'));
      }
      setIsLoading(false);
    }
  };

  const handlePayNow = async () => {
    setIsLoading(true);
    try {
      const userId = auth?.currentUser?.uid;
      if (!userId) throw new Error(t('partner_login_err_session_expired'));
      const res = await fetch('/api/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageId: 'partner_monthly', userId }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || t('partner_login_err_payment'));
      window.location.href = data.url;
    } catch (err: any) { setError(err.message); setIsLoading(false); }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setIsLoading(true);
    try {
      // Phase 9.5 hotfix c3 — route via API Resend (anti-SPAM vs Firebase Auth default).
      const res = await fetch('/api/auth/send-reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        setError(t('partner_login_err_reset_email'));
      } else {
        setResetSent(true);
      }
    } catch {
      setError(t('partner_login_err_reset_email'));
    }
    setIsLoading(false);
  };

  // ── NAV ──
  const Nav = () => (
    <nav className="sticky top-0 z-50 border-b border-white/5 backdrop-blur-xl bg-black/90">
      <div className="container mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.back()} className="text-white/40 hover:text-white/70 transition mr-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Link href="/" className="flex items-center gap-2">
            {/* Accent feature — SVG inline (admin Couleur principale). */}
            <SpordateurLogo className="h-8 w-8 text-accent" />
            <span className="text-lg font-light tracking-widest uppercase">Spordateur</span>
          </Link>
        </div>
        <Link href="/partner/register" className="text-sm text-accent hover:text-accent/80 transition font-light">
          {t('partner_login_become_partner')}
        </Link>
      </div>
    </nav>
  );

  // ── STATUS SCREENS ──
  if (view === 'status') {
    return (
      <div className="min-h-screen bg-black text-white">
        <Nav />
        <div className="flex items-center justify-center min-h-[85vh] px-4">
          <div className="max-w-md w-full text-center space-y-6">
            {partnerStatus === 'no_partner' && (
              <>
                <div className="w-20 h-20 rounded-full bg-orange-500/10 border border-orange-500/20 flex items-center justify-center mx-auto">
                  <ShieldAlert className="h-10 w-10 text-orange-400" />
                </div>
                <h1 className="text-2xl font-extralight tracking-tight">{t('partner_login_no_partner_title')}</h1>
                <p className="text-white/50 font-light">{t('partner_login_no_partner_desc')}</p>
                <Button asChild className="bg-accent hover:bg-accent/80 text-white font-semibold h-12 rounded-full px-8">
                  <Link href="/partner/register">{t('partner_login_become_partner')}</Link>
                </Button>
              </>
            )}

            {partnerStatus === 'needs_payment' && (
              <>
                <div className="w-20 h-20 rounded-full bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center mx-auto">
                  <CreditCard className="h-10 w-10 text-yellow-400" />
                </div>
                <h1 className="text-2xl font-extralight tracking-tight">{t('partner_login_needs_payment_title')}</h1>
                <p className="text-white/50 font-light">
                  {t('partner_login_needs_payment_welcome')} <strong className="text-white">{partnerName}</strong>. {t('partner_login_needs_payment_activate')}
                </p>
                <div className="bg-accent/5 border border-accent/20 rounded-2xl p-6">
                  <p className="text-4xl font-extralight text-white">49 <span className="text-lg text-white/40">{t('partner_login_chf_month')}</span></p>
                </div>
                {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
                <Button onClick={handlePayNow} disabled={isLoading} className="w-full bg-accent hover:bg-accent/80 text-white font-semibold h-14 rounded-full">
                  {isLoading ? <Loader2 className="animate-spin mr-2" /> : <CreditCard className="mr-2 h-4 w-4" />}
                  {t('partner_login_pay_subscription')}
                </Button>
              </>
            )}

            {partnerStatus === 'pending_approval' && (
              <>
                <div className="w-20 h-20 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto">
                  <AlertTriangle className="h-10 w-10 text-amber-400" />
                </div>
                <h1 className="text-2xl font-extralight tracking-tight text-amber-400">{t('partner_login_pending_title')}</h1>
                <p className="text-white/50 font-light">
                  {t('partner_login_pending_desc_1')} <strong className="text-white">{partnerName}</strong> {t('partner_login_pending_desc_2')}
                </p>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6 text-left space-y-3">
                  <div className="flex items-center gap-3">
                    <CheckCircle className="h-4 w-4 text-green-400" />
                    <span className="text-sm text-green-400 font-light">{t('partner_login_subscription_paid')}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-4 w-4 rounded-full border-2 border-amber-400 animate-pulse" />
                    <span className="text-sm text-amber-400 font-light">{t('partner_login_admin_validation_in_progress')}</span>
                  </div>
                </div>
                <Button onClick={() => router.push('/')} className="bg-white/5 hover:bg-white/10 border border-white/10 text-white font-light rounded-full px-8 h-12">
                  {t('partner_login_back_home')}
                </Button>
              </>
            )}

            {partnerStatus === 'cancelled' && (
              <>
                <div className="w-20 h-20 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
                  <ShieldAlert className="h-10 w-10 text-red-400" />
                </div>
                <h1 className="text-2xl font-extralight tracking-tight text-red-400">{t('partner_login_cancelled_title')}</h1>
                <p className="text-white/50 font-light">{t('partner_login_cancelled_desc')}</p>
                {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
                <Button onClick={handlePayNow} disabled={isLoading} className="w-full bg-accent hover:bg-accent/80 text-white font-semibold h-14 rounded-full">
                  {isLoading ? <Loader2 className="animate-spin mr-2" /> : <CreditCard className="mr-2 h-4 w-4" />}
                  {t('partner_login_renew_subscription')}
                </Button>
              </>
            )}

            {partnerStatus === 'refused' && (
              <>
                <div className="w-20 h-20 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
                  <ShieldAlert className="h-10 w-10 text-red-400" />
                </div>
                <h1 className="text-2xl font-extralight tracking-tight text-red-400">{t('partner_login_refused_title')}</h1>
                <p className="text-white/50 font-light">{t('partner_login_refused_desc')}</p>
                <Button onClick={() => router.push('/')} className="bg-white/5 hover:bg-white/10 border border-white/10 text-white font-light rounded-full px-8 h-12">
                  {t('partner_login_back_home')}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── FORGOT PASSWORD ──
  if (view === 'forgot') {
    return (
      <div className="min-h-screen bg-black text-white">
        <Nav />
        <div className="flex items-center justify-center min-h-[85vh] px-4">
          <div className="max-w-md w-full space-y-8">
            <div className="text-center space-y-3">
              <h1 className="text-2xl font-extralight tracking-tight">{t('partner_login_reset_title')}</h1>
              <p className="text-white/50 font-light">{t('partner_login_reset_desc')}</p>
            </div>

            {resetSent ? (
              <div className="text-center space-y-6">
                <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto">
                  <CheckCircle className="h-8 w-8 text-green-400" />
                </div>
                <p className="text-green-400 font-light">{t('partner_login_reset_sent_prefix')} <strong>{email}</strong>.</p>
                <Button onClick={() => { setView('login'); setResetSent(false); }} className="bg-white/5 hover:bg-white/10 border border-white/10 text-white font-light rounded-full px-8 h-12">
                  {t('partner_login_back_to_login')}
                </Button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <Input type="email" placeholder={t('partner_login_email_pro_placeholder')} value={email} onChange={e => setEmail(e.target.value)} required
                  className="bg-black/50 border-white/10 text-white h-12 rounded-xl focus:border-accent/50" />
                <Button disabled={isLoading} type="submit" className="w-full bg-accent hover:bg-accent/80 text-white font-semibold h-12 rounded-full">
                  {isLoading ? <Loader2 className="animate-spin mr-2" /> : null} {t('partner_login_send_link')}
                </Button>
                <button type="button" onClick={() => setView('login')} className="w-full text-sm text-white/30 hover:text-white/50 font-light py-2">
                  {t('partner_login_cancel')}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── LOGIN FORM ──
  return (
    <div className="min-h-screen bg-black text-white">
      <Nav />

      <div className="flex items-center justify-center min-h-[85vh] px-4">
        <div className="max-w-md w-full space-y-8">
          <div className="text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mx-auto">
              <Building className="h-8 w-8 text-accent" />
            </div>
            <h1 className="text-3xl font-extralight tracking-tight">{t('partner_login_partner_space')}</h1>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

            <div className="bg-white/5 border border-white/10 rounded-2xl p-6 space-y-5">
              <div>
                <Label className="text-white/40 text-xs font-light">{t('partner_login_email_label')}</Label>
                <Input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                  className="bg-black/50 border-white/10 text-white h-12 rounded-xl mt-1.5 focus:border-accent/50" />
              </div>
              <div>
                <div className="flex justify-between items-center">
                  <Label className="text-white/40 text-xs font-light">{t('partner_login_password_label')}</Label>
                  <button type="button" onClick={() => setView('forgot')} className="text-xs text-accent hover:underline font-light">
                    {t('partner_login_forgot_password')}
                  </button>
                </div>
                <div className="relative mt-1.5">
                  <Input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required
                    className="bg-black/50 border-white/10 text-white h-12 rounded-xl pr-12 focus:border-accent/50" />
                  <button type="button" onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition">
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>
            </div>

            <Button disabled={isLoading} type="submit" className="w-full bg-accent hover:bg-accent/80 text-white font-semibold h-14 text-base rounded-full">
              {isLoading ? <Loader2 className="animate-spin mr-2" /> : <Lock className="mr-2 h-4 w-4" />}
              {t('partner_login_sign_in')}
            </Button>
          </form>

          {/* Separator */}
          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-white/10" />
            <span className="text-xs text-white/20 font-light">{t('partner_login_or')}</span>
            <div className="flex-1 h-px bg-white/10" />
          </div>

          {/* Google Sign-in */}
          <Button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="w-full h-14 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-light text-base rounded-full flex items-center justify-center gap-3"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            {t('partner_login_continue_google')}
          </Button>

          <p className="text-center text-sm text-white/30 font-light">
            {t('partner_login_not_partner_yet')} <Link href="/partner/register" className="text-accent hover:underline">{t('partner_login_apply_here')}</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
