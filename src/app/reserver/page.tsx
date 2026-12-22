'use client';

// 259 — « Réserver un cours » (maquettes R2 à R5). Le contenu vit dans le composant ; Suspense pour
// useSearchParams (retour du paiement : ?achat=…).
import { Suspense } from 'react';
import ReserverDuo from '@/components/duo259/ReserverDuo';

export default function PageReserver() {
  return (
    <Suspense fallback={null}>
      <ReserverDuo />
    </Suspense>
  );
}
