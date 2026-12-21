"use client";

import Link from "next/link";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from 'lucide-react';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { urlCompteAfroboost } from '@/lib/design218/navigation';
import { SpordateurLogo } from "@/components/SpordateurLogo";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from "@/context/AuthContext";
import { useSearchParams } from 'next/navigation';
import { getUser } from "@/services/firestore";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useLanguage();
  const lienAfroboost = urlCompteAfroboost(EN_MODE_INTEGRE, '/activities');
  const { login, loginWithGoogle, resetPassword, isLoggedIn, loading: authLoading, error, clearError } = useAuth();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showResetForm, setShowResetForm] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });

  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirect');

  // Redirect if already logged in — check role for admin
  useEffect(() => {
    if (!authLoading && isLoggedIn) {
      // If there's a redirect param, use it
      if (redirectTo) {
        router.replace(redirectTo);
        return;
      }

      // Check Firestore user role for admin redirect
      const checkRole = async () => {
        try {
          const { user: authUser } = await import('firebase/auth').then(m => ({ user: m.getAuth().currentUser }));
          if (authUser) {
            const profile = await getUser(authUser.uid);
            if (profile?.role === 'admin') {
              router.replace('/admin/revenue');
              return;
            }
          }
        } catch {
          // Ignore errors, default to discovery
        }
        router.replace('/activities');
      };

      checkRole();
    }
  }, [isLoggedIn, authLoading, router, redirectTo]);

  // Show Firebase errors as toasts
  useEffect(() => {
    if (error) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: error,
      });
      clearError();
    }
  }, [error, toast, clearError]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(formData.email, formData.password);
    } catch {
      // Error already handled by AuthContext
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch {
      // Error already handled by AuthContext
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail) return;

    setLoading(true);
    try {
      await resetPassword(resetEmail);
      toast({
        title: "Email envoyé",
        description: "Un lien de réinitialisation a été envoyé à votre adresse email.",
      });
      setShowResetForm(false);
      setResetEmail('');
    } catch {
      // Error already handled by AuthContext
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="d218 flex items-center justify-center min-h-[calc(100vh-12rem)]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[color:var(--sv-papier)]"></div>
      </div>
    );
  }

  return (
    <div className="d218 flex items-center justify-center min-h-[calc(100vh-12rem)] p-4">
      <Card className="mx-auto max-w-sm w-full d218-carte">
        {showResetForm ? (
          /* ---- Forgot Password Form ---- */
          <form onSubmit={handleResetPassword}>
            <CardHeader className="items-center text-center">
              <Link href="/" className="flex items-center justify-center space-x-2 mb-4">
                {/* Accent feature — SVG inline qui suit text-[color:var(--sv-papier)] (admin Couleur principale). */}
                <SpordateurLogo className="h-10 w-10 text-[color:var(--sv-papier)]" />
                <span className="d218-titre-2">Rencontre</span>
              </Link>
              <CardTitle className="d218-titre !text-[34px]">Mot de passe oublié</CardTitle>
              <CardDescription>
                Entrez votre email pour recevoir un lien de réinitialisation.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="reset-email">Email</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    placeholder="m@example.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    required
                  />
                </div>
                <Button
                  type="submit"
                  className="d218-pilule w-full"
                  disabled={loading}
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
                      Envoi...
                    </span>
                  ) : (
                    "Envoyer le lien"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setShowResetForm(false)}
                >
                  Retour à la connexion
                </Button>
              </div>
            </CardContent>
          </form>
        ) : (
          /* ---- Login Form ---- */
          <form onSubmit={handleSubmit}>
            <CardHeader className="items-center text-center">
              <Link href="/" className="flex items-center justify-center space-x-2 mb-4">
                {/* Accent feature — SVG inline qui suit text-[color:var(--sv-papier)] (admin Couleur principale). */}
                <SpordateurLogo className="h-10 w-10 text-[color:var(--sv-papier)]" />
                <span className="d218-titre-2">Rencontre</span>
              </Link>
              <CardTitle className="d218-titre !text-[34px]">Connexion</CardTitle>
              <CardDescription>
                Entrez votre email pour vous connecter à votre compte
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4">
                {/* Google Sign-In Button */}
                <Button
                  type="button"
                  variant="outline"
                  className="d218-pilule-2 w-full gap-3"
                  onClick={handleGoogleLogin}
                  disabled={loading}
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  Continuer avec Google
                </Button>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <Separator className="w-full bg-border/20" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-[color:var(--sv-carte)] px-2 text-[color:var(--sv-gris)]">ou par email</span>
                  </div>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="m@example.com"
                    value={formData.email}
                    onChange={handleChange}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <div className="flex items-center">
                    <Label htmlFor="password">Mot de passe</Label>
                    <button
                      type="button"
                      onClick={() => setShowResetForm(true)}
                      className="ml-auto inline-block text-sm underline text-foreground/60 hover:text-foreground"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      value={formData.password}
                      onChange={handleChange}
                      required
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button
                  type="submit"
                  className="d218-pilule w-full"
                  disabled={loading}
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
                      Connexion...
                    </span>
                  ) : (
                    "Se connecter"
                  )}
                </Button>
                {/* 218 — « Continuer avec mon compte Afroboost » en DEUXIÈME position, sous la connexion
                    normale (décision du 21/12). Pont existant /api/spordate/enter d'afroboost.com : il ne
                    reconnaît que les coachs aujourd'hui, d'où le sous-titre. Mode intégré seulement. */}
                {lienAfroboost && (
                  <div className="grid gap-1.5 pt-1">
                    <a href={lienAfroboost} className="d218-pilule-2 w-full" data-testid="continuer-afroboost">
                      {t('d218_compte_afroboost')}
                    </a>
                    <p className="d218-petit text-center">{t('d218_compte_afroboost_sous_titre')}</p>
                  </div>
                )}
              </div>
              <div className="mt-4 text-center text-sm">
                Pas de compte ?{" "}
                <Link href="/signup" className="d218-lien">
                  Créer un profil
                </Link>
              </div>
              <div className="mt-6 text-center">
                <Link href="/admin/revenue" className="text-[10px] text-white/10 hover:text-white/30 transition">
                  Administration
                </Link>
              </div>
            </CardContent>
          </form>
        )}
      </Card>
    </div>
  );
}
