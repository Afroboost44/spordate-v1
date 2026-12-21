import Header from "@/components/layout/header";
import BottomNav from "@/components/layout/bottom-nav";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { RechargeBanner } from "@/components/payment/RechargeBanner";

export default function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <Header />
      <RechargeBanner />
      {/* 218 — pas de marge basse ici : l'espaceur de la barre commune (BottomNav) la fournit. */}
      <main>{children}</main>
      <BottomNav />
    </AuthGuard>
  );
}
