'use client';

/** 184 — La page « Plus » : les outils rangés en tiroirs. Éteinte (`settings/features.tiroirsPlus`) : on va au profil. */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Tiroirs } from '@/components/plus/Tiroirs';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { usePartenaireActif } from '@/lib/partner/usePartenaireActif';
import { tiroirsPour, tiroirsVisibles } from '@/lib/plus/tiroirs';
import { useFeatureFlags } from '@/lib/site/useFeatureFlags';

export default function PlusPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const { user, userProfile, loading: compteEnCours, logout } = useAuth();
  const { tiroirsPlus, discoveryEnabled, loading: reglagesEnCours } = useFeatureFlags();
  const partenaire = usePartenaireActif(user?.email);
  const visible = tiroirsVisibles(tiroirsPlus, { connecte: !!user, role: userProfile?.role });
  const pret = !compteEnCours && !reglagesEnCours && !!userProfile;

  useEffect(() => { if (pret && !visible) router.replace('/profile'); }, [pret, visible, router]);
  if (!pret || !visible) return null;

  const tiroirs = tiroirsPour({ partenaire, admin: userProfile?.role === 'admin', formule: !!userProfile?.isPremium, decouverte: discoveryEnabled, integre: EN_MODE_INTEGRE });
  return (
    <div className="mx-auto max-w-xl px-4 pb-10">
      <h1 className="border-b border-white/10 py-5 text-center text-2xl font-light">{language === 'en' ? 'More' : language === 'de' ? 'Mehr' : 'Plus'}</h1>
      <Tiroirs tiroirs={tiroirs} langue={language} onDeconnexion={() => { void logout(); }} />
    </div>
  );
}
