'use client';

import { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';

/** Ce compte est-il un partenaire approuvé et actif ? Sert à l'AFFICHAGE ; les pages partenaire gardent leur propre garde. */
export function usePartenaireActif(email: string | null | undefined): boolean {
  const [actif, setActif] = useState(false);
  useEffect(() => {
    setActif(false);
    if (!email || !db || !isFirebaseConfigured) return;
    let annule = false;
    getDocs(query(collection(db, 'partners'), where('email', '==', email), limit(1)))
      .then((snap) => {
        const p = snap.docs[0]?.data();
        if (!annule) setActif(p?.isApproved === true && p?.subscriptionStatus === 'active');
      })
      .catch(() => { /* lecture impossible : rien de plus n'est montré */ });
    return () => { annule = true; };
  }, [email]);
  return actif;
}
