import Footer from "@/components/layout/footer";
import Header from "@/components/layout/header";
import BottomNav from "@/components/layout/bottom-nav";
import { AuthGuard } from "@/components/auth/AuthGuard";

export default function DiscoveryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <Header />
      {/* 257 — plus de marge pb-20 : l'espaceur de la barre du bas (d218-barre-espace) suffit ; avec les
          deux, la carte de la maquette 10 faisait défiler l'écran de 80 px sur téléphone. */}
      <main>{children}</main>
      <div className="hidden md:block"><Footer /></div>
      <BottomNav />
    </AuthGuard>
  );
}
