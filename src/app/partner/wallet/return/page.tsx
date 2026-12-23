"use client";

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { CheckCircle, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function StripeConnectReturnPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const accountId = searchParams.get('account');

    if (!accountId) {
      setStatus('error');
      setMessage(t('wallet_return_missing_params'));
      return;
    }

    if (!user) return;   // 287 — attendre la session : le serveur exige le jeton du compte connecté
    const verifyAndSave = async () => {
      try {
        // 287 — le navigateur n'écrit plus le compte Stripe : le serveur vérifie que le compte a été créé pour
        // la fiche du compte connecté, puis l'enregistre (prive/revenus, Admin SDK). Le partnerId de l'URL
        // n'est plus lu.
        const token = await (await import('@/lib/firebase')).auth?.currentUser?.getIdToken();
        if (!token) throw new Error(t('wallet_return_verification_error'));
        const res = await fetch('/api/stripe-connect/confirmer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ accountId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t('wallet_return_verification_error'));

        if (data.detailsSubmitted) {
          setStatus('success');
          setMessage(t('wallet_return_success_message'));
        } else {
          setStatus('error');
          setMessage(t('wallet_return_incomplete_message'));
        }
      } catch (err: any) {
        console.error('[Stripe Return]', err);
        setStatus('error');
        setMessage(err.message || t('wallet_return_verification_error'));
      }
    };

    verifyAndSave();
  }, [searchParams, user, t]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4">
      <div className="max-w-sm w-full text-center space-y-6">
        {status === 'loading' && (
          <>
            <div className="w-16 h-16 rounded-full bg-accent/10 border border-accent/20 flex items-center justify-center mx-auto">
              <Loader2 className="h-8 w-8 text-accent animate-spin" />
            </div>
            <p className="text-white/50 font-light">{t('wallet_return_verifying')}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto">
              <CheckCircle className="h-8 w-8 text-green-400" />
            </div>
            <div>
              <h2 className="text-xl font-extralight text-white mb-2">{t('wallet_return_connected_heading')}</h2>
              <p className="text-white/40 font-light text-sm">{message}</p>
            </div>
            <Button
              onClick={() => router.push('/partner/wallet')}
              className="bg-accent hover:bg-accent/80 text-white rounded-full h-12 px-8 font-light"
            >
              {t('wallet_return_back_to_wallet')}
            </Button>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
              <AlertCircle className="h-8 w-8 text-red-400" />
            </div>
            <div>
              <h2 className="text-xl font-extralight text-white mb-2">{t('wallet_return_problem_heading')}</h2>
              <p className="text-white/40 font-light text-sm">{message}</p>
            </div>
            <Button
              onClick={() => router.push('/partner/wallet')}
              className="bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-full h-12 px-8 font-light"
            >
              {t('wallet_return_retry')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
