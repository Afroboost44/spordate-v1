import Footer from "@/components/layout/footer";
import Header from "@/components/layout/header";
import BottomNav from "@/components/layout/bottom-nav";
import { AuthGuard } from "@/components/auth/AuthGuard";

export default function Layout259({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <Header />
      {/* 259 — même cadre que Rencontre (en-tête 257, barre du bas). */}
      <main>{children}</main>
      <div className="hidden md:block"><Footer /></div>
      <BottomNav />
    </AuthGuard>
  );
}
