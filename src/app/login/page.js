'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user) {
      try {
        router.replace('/sistema');
      } catch {}
    }
  }, [loading, router, user]);

  const handleLoginClick = async () => {
    try {
      await login();
    } catch {}
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#09090b] px-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-8 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold text-zinc-50 tracking-tight">
            Acessar sistema
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Use sua conta vinculada ao Espaço Fran Kokott para entrar.
          </p>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <div className="loading-spinner border-yellow-500/40" />
            <p className="text-xs text-zinc-400">Verificando sua sessão...</p>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleLoginClick}
            className="btn btn-primary w-full justify-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            Entrar com Google
          </button>
        )}

        <p className="mt-6 text-[10px] text-zinc-500 text-center leading-relaxed">
          Em caso de dúvidas ou problemas de acesso, entre em contato com a administração
          do Espaço Fran Kokott.
        </p>
      </div>
    </div>
  );
}

