'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

export default function Home() {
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

  const handleAreaEquipeClick = (event) => {
    event.preventDefault();
    try {
      if (typeof window === 'undefined') return;
      const password = window.prompt('Digite a senha de acesso ao sistema:');
      if (password === null) return;
      if (password === 'equipe2026') {
        if (typeof login === 'function') {
          login();
        }
      } else {
        window.alert('Senha incorreta. Acesso negado.');
      }
    } catch {
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <main className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'url(https://images.unsplash.com/photo-1600948836101-f9ffda59d250?auto=format&fit=crop&q=80&w=2036&ixlib=rb-4.0.3)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/80 via-zinc-950/90 to-zinc-950" />

        <div className="relative z-10 flex w-full max-w-5xl flex-col items-center gap-10 lg:flex-row lg:items-stretch">
          <section className="flex max-w-xl flex-1 flex-col items-center text-center lg:items-start lg:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-zinc-500 mb-3">
              Beleza de alto padrão
            </p>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
              <span className="text-zinc-200">Espaço</span>
              <br />
              <span className="bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500 bg-clip-text text-transparent">
                Fran Kokott
              </span>
            </h1>
            <p className="mt-5 max-w-md text-sm text-zinc-400 sm:text-base">
              Cabelo, maquiagem e bem-estar em um ambiente intimista, com atendimento exclusivamente com hora marcada em
              Almirante Tamandaré.
            </p>
          </section>

          <section className="relative w-full max-w-md flex-1">
            <div className="relative rounded-3xl border border-zinc-800/80 bg-zinc-900/80 p-6 shadow-[0_18px_70px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-7">
              <div className="absolute inset-x-6 top-0 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-yellow-500/60 to-transparent" />

              <div className="mb-6 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-zinc-500">
                    Endereço
                  </p>
                  <p className="mt-2 text-sm font-medium text-zinc-100">
                    Rua Angelo Prodócimo, 644
                  </p>
                  <p className="text-xs text-zinc-400">Jd. Apucarana • Almirante Tamandaré/PR</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-yellow-500/10 text-yellow-400 ring-1 ring-yellow-500/40">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 111.314 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                </div>
              </div>

              <a
                href="https://www.google.com/maps/search/?api=1&query=Rua+Angelo+Prodocimo+644+Almirante+Tamandare"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs font-medium text-yellow-400 transition-colors hover:text-yellow-300"
              >
                Ver no mapa
                <span className="text-[10px]">↗</span>
              </a>

              <div className="mt-6 space-y-3">
                <a
                  href="https://wa.me/5541988638896"
                  className="group inline-flex w-full items-center justify-center gap-3 rounded-full bg-emerald-500 px-6 py-3.5 text-sm font-semibold text-zinc-950 shadow-lg shadow-emerald-500/30 transition-transform transition-shadow duration-300 hover:bg-emerald-400 hover:shadow-emerald-400/40 active:scale-95"
                >
                  <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.506-.669-.516-.173-.009-.371-.009-.57-.009-.198 0-.52.074-.792.372-.272.297-1.04 1.017-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
                  </svg>
                  Agendar pelo WhatsApp
                </a>

                <p className="text-center text-[11px] leading-relaxed text-zinc-400">
                  Atendimento exclusivamente com hora marcada. Para encaixes ou horários especiais, entre em contato pelo
                  WhatsApp.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="relative z-10 border-t border-zinc-800/70 bg-zinc-950/95 px-4 py-5 text-center text-[11px] text-zinc-500">
        <p>© 2025 Espaço Fran Kokott. Todos os direitos reservados.</p>
        <button
          type="button"
          onClick={handleAreaEquipeClick}
          className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.25em] text-zinc-600 transition-colors hover:text-yellow-400"
        >
          <span className="text-xs">🔒</span>
          Área da equipe
        </button>
      </footer>
    </div>
  );
}
