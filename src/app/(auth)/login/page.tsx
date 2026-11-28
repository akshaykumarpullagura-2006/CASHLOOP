'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Lock, ShieldCheck, ArrowRight } from 'lucide-react';
import { Button, Card, CardContent, Input, Label } from '@/components/ui/primitives';
import { toast } from 'sonner';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setErrorMsg(error.message);
        toast.error(error.message);
        return;
      }
      toast.success('Welcome back to CashLoop');
      router.push('/');
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#020617] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#10B981] flex items-center justify-center font-bold text-slate-950 text-lg shadow-lg shadow-emerald-500/20">
            CL
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">CashLoop</h1>
          <p className="text-xs text-slate-400">Track. Manage. Control Your Cash Flow.</p>
        </div>

        <Card className="border-slate-800 bg-slate-900/90 text-slate-100">
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-center gap-2 rounded-lg bg-slate-800/70 px-3 py-2 text-xs text-slate-300">
              <ShieldCheck className="h-4 w-4 text-[#10B981] shrink-0" />
              <span>Single-owner private vault. Public registration is disabled.</span>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-slate-300">
                  Owner Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@example.com"
                  className="bg-slate-950 border-slate-800 text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-slate-300">
                  Password
                </Label>
                <Input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="bg-slate-950 border-slate-800 text-white"
                />
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-red-800/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                  {errorMsg}
                </div>
              )}

              <Button
                type="submit"
                variant="emerald"
                size="lg"
                className="w-full"
                disabled={loading}
              >
                <Lock className="h-4 w-4" />
                {loading ? 'Verifying...' : 'Sign In to CashLoop'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
