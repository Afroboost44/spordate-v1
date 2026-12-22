import Header from "@/components/layout/header";
import BottomNav from "@/components/layout/bottom-nav";
import { AuthGuard } from "@/components/auth/AuthGuard";

/**
 * 259 — même cadre que l'espace membre (en-tête 257, barre du bas du site), SANS le pied de page
 * public (les maquettes R2-R6 n'en ont pas) ; tout l'écran au fond encre, à 390 comme à 1280.
 */
export default function Layout259({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <Header />
      <main className="d218 d218-r259 bg-[color:var(--sv-encre)] min-h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h))]">{children}</main>
      <BottomNav />
    </AuthGuard>
  );
}
