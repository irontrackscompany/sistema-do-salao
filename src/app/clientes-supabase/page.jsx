'use client';

import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';

export default function ClientesSupabasePage() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMessage('Configuração do Supabase ausente. Verifique as variáveis de ambiente.');
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        const { data, error } = await supabase
          .from('clientes')
          .select('*')
          .order('name');

        if (error) {
          setErrorMessage(error.message || 'Erro ao carregar clientes.');
          return;
        }

        if (!cancelled) {
          setClients(Array.isArray(data) ? data : []);
        }
      } catch (e) {
        setErrorMessage(e?.message || 'Erro inesperado ao carregar clientes.');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[var(--app-bg)] text-[var(--app-fg)]">
        <div className="loading-spinner h-10 w-10 border-yellow-500/40" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--app-bg)] text-[var(--app-fg)]">
        <div className="max-w-md w-full bg-red-500/10 border border-red-500/20 text-red-200 rounded-xl p-4 text-center text-sm">
          <div className="font-semibold mb-1">Erro ao conectar no Supabase</div>
          <div className="mb-3">{errorMessage}</div>
          <div className="text-xs text-red-300">
            Confirme URL, chave pública e políticas de acesso da tabela clientes.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--app-bg)] px-4 py-6 text-[var(--app-fg)]">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-[var(--app-fg)] mb-4">Clientes via Supabase</h1>
        <p className="text-sm text-[var(--app-text-muted)] mb-6">
          Esta tela lista diretamente os clientes da tabela <span className="font-mono">clientes</span> no Supabase.
        </p>

        {clients.length === 0 ? (
          <div className="card rounded-xl border border-dashed border-zinc-800 p-6 text-center text-[var(--app-text-subtle)] text-sm">
            Nenhum cliente encontrado no Supabase.
          </div>
        ) : (
          <div className="card rounded-2xl overflow-hidden">
            <div className="max-h-[70vh] overflow-y-auto divide-y divide-zinc-800">
              {clients.map((client) => (
                <div
                  key={client.id}
                  className="flex items-center justify-between px-4 py-3 hover:bg-zinc-950/30 transition-colors"
                >
                  <div className="flex flex-col gap-1">
                    <div className="font-medium text-[var(--app-fg)] text-sm sm:text-base">
                      {client?.name || 'Sem nome'}
                    </div>
                    <div className="text-xs text-[var(--app-text-muted)] flex flex-wrap gap-2">
                      {client?.phone && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          {client.phone}
                        </span>
                      )}
                      {client?.birth && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-yellow-500/10 text-yellow-200 border border-yellow-500/20">
                          Nasc.: {client.birth}
                        </span>
                      )}
                    </div>
                  </div>
                  {client?.phone && (
                    <a
                      href={`https://wa.me/55${String(client.phone).replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-4 inline-flex items-center justify-center h-11 px-4 rounded-full bg-emerald-500 text-zinc-950 text-xs sm:text-sm font-semibold shadow-lg shadow-emerald-500/10 hover:bg-emerald-400 active:scale-95 transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    >
                      Abrir WhatsApp
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
