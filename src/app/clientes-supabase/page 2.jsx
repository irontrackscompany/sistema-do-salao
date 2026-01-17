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
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-center text-sm">
          <div className="font-semibold mb-1">Erro ao conectar no Supabase</div>
          <div className="mb-3">{errorMessage}</div>
          <div className="text-xs text-red-500">
            Confirme URL, chave pública e políticas de acesso da tabela clientes.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Clientes via Supabase</h1>
        <p className="text-sm text-gray-500 mb-6">
          Esta tela lista diretamente os clientes da tabela <span className="font-mono">clientes</span> no Supabase.
        </p>

        {clients.length === 0 ? (
          <div className="bg-white rounded-xl border border-dashed border-gray-300 p-6 text-center text-gray-400 text-sm">
            Nenhum cliente encontrado no Supabase.
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="max-h-[70vh] overflow-y-auto divide-y divide-gray-100">
              {clients.map((client) => (
                <div
                  key={client.id}
                  className="flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex flex-col gap-1">
                    <div className="font-medium text-gray-900 text-sm sm:text-base">
                      {client?.name || 'Sem nome'}
                    </div>
                    <div className="text-xs text-gray-500 flex flex-wrap gap-2">
                      {client?.phone && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
                          {client.phone}
                        </span>
                      )}
                      {client?.birth && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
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
                      className="ml-4 inline-flex items-center justify-center h-11 px-4 rounded-full bg-emerald-600 text-white text-xs sm:text-sm font-semibold shadow-sm hover:bg-emerald-700 active:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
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

