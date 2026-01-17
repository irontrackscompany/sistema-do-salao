'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getSupabaseClient,
  isValidSupabaseUrl,
  normalizeSupabaseUrlForStorage,
  setSupabaseLocalConfig,
} from '@/lib/supabaseClient';
import { toast } from 'sonner';

const AuthContext = createContext({});

const initialConfig = {
  adminEmails: ['djmkbrasil@gmail.com'],
  cardRates: {
    pix: 0,
    dinheiro: 0,
    debito: 0.0199,
    credito_1x: 0.0499,
    credito_2x: 0.0599,
  },
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const supabaseMissingNotifiedRef = useRef(false);
  const [authBootKey, setAuthBootKey] = useState(0);
  const [supabaseSetupOpen, setSupabaseSetupOpen] = useState(false);
  const [supabaseSetupUrl, setSupabaseSetupUrl] = useState('');
  const [supabaseSetupAnonKey, setSupabaseSetupAnonKey] = useState('');
  const [supabaseSetupSaving, setSupabaseSetupSaving] = useState(false);
  const [config, setConfig] = useState(initialConfig);
  const configRef = useRef(initialConfig);
  configRef.current = config;

  const mapSupabaseUser = (supabaseUser) => {
    if (!supabaseUser) return null;
    const email = supabaseUser?.email ?? null;
    const meta = supabaseUser?.user_metadata ?? {};
    const displayName =
      meta?.full_name ??
      meta?.name ??
      (typeof email === 'string' && email.includes('@') ? email.split('@')[0] : email) ??
      '';
    const photoURL = meta?.avatar_url ?? meta?.picture ?? null;
    return {
      uid: supabaseUser?.id ?? null,
      email,
      displayName,
      photoURL,
    };
  };

  const fetchConfig = useCallback(async (supabase) => {
    try {
      const { data, error } = await supabase
        .from('app_config')
        .select('admin_emails, card_rates')
        .eq('id', 'general')
        .maybeSingle();

      if (error || !data) return null;

      const fallback = configRef.current || initialConfig;
      const next = {
        adminEmails:
          Array.isArray(data?.admin_emails) && data.admin_emails.length
            ? data.admin_emails
            : fallback.adminEmails,
        cardRates:
          data?.card_rates && typeof data.card_rates === 'object'
            ? data.card_rates
            : fallback.cardRates,
      };

      setConfig((prev) => ({ ...prev, ...next }));
      return next;
    } catch {
      return null;
    }
  }, []);

  const isLocalDev = useCallback(() => {
    try {
      if (process.env.NODE_ENV !== 'development') return false;
      const host = typeof window !== 'undefined' ? String(window?.location?.hostname || '') : '';
      return host === 'localhost' || host === '127.0.0.1';
    } catch {
      return false;
    }
  }, []);

  const configureSupabaseLocal = useCallback(async () => {
    if (!isLocalDev()) {
      toast.error('Supabase não configurado', {
        description: 'Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.',
      });
      return false;
    }

    try {
      try {
        const url =
          (typeof window !== 'undefined' && window?.localStorage?.getItem?.('supabase:url')) ||
          '';
        const key =
          (typeof window !== 'undefined' && window?.localStorage?.getItem?.('supabase:anonKey')) ||
          '';
        setSupabaseSetupUrl(String(url ?? ''));
        setSupabaseSetupAnonKey(String(key ?? ''));
      } catch {}
      setSupabaseSetupOpen(true);
      return false;
    } catch {
      toast.error('Falha ao abrir configuração local.');
      return false;
    }
  }, [isLocalDev]);

  const saveSupabaseLocalConfig = useCallback(async () => {
    if (!isLocalDev()) return;
    if (supabaseSetupSaving) return;

    setSupabaseSetupSaving(true);
    try {
      const normalizedUrl = normalizeSupabaseUrlForStorage(supabaseSetupUrl);
      const normalizedKey = String(supabaseSetupAnonKey ?? '').trim();

      try {
        if (normalizedUrl && normalizedUrl !== (supabaseSetupUrl || '')) setSupabaseSetupUrl(normalizedUrl);
      } catch {}
      try {
        if (normalizedKey !== (supabaseSetupAnonKey || '')) setSupabaseSetupAnonKey(normalizedKey);
      } catch {}

      if (!normalizedUrl || !isValidSupabaseUrl(normalizedUrl)) {
        toast.error('URL inválida', { description: 'Use um link HTTP/HTTPS, ex: https://xxxx.supabase.co' });
        return;
      }
      if (!normalizedKey) {
        toast.error('Anon key inválida', { description: 'Cole a anon/public key do Supabase.' });
        return;
      }

      const ok = setSupabaseLocalConfig({ url: normalizedUrl, anonKey: normalizedKey });
      if (!ok) {
        toast.error('Configuração inválida', { description: 'URL e chave são obrigatórias.' });
        return;
      }
      supabaseMissingNotifiedRef.current = false;
      setAuthBootKey((k) => (Number.isFinite(k) ? k + 1 : 1));
      setSupabaseSetupOpen(false);
      toast.success('Supabase local configurado.');
    } catch (error) {
      const message =
        (error && typeof error === 'object' && 'message' in error && error.message) ||
        (typeof error === 'string' ? error : '') ||
        '';
      toast.error('Falha ao salvar configuração.', { description: message || 'Erro desconhecido.' });
    } finally {
      setSupabaseSetupSaving(false);
    }
  }, [isLocalDev, supabaseSetupAnonKey, supabaseSetupSaving, supabaseSetupUrl]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      if (!supabaseMissingNotifiedRef.current) {
        supabaseMissingNotifiedRef.current = true;
        toast.error('Supabase não configurado.', {
          description: 'Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.',
          action: isLocalDev()
            ? {
                label: 'Configurar (local)',
                onClick: (event) => {
                  try {
                    event?.preventDefault?.();
                  } catch {}
                  configureSupabaseLocal();
                },
              }
            : undefined,
        });
      }
      setUser(null);
      setIsAdmin(false);
      setLoading(false);
      return () => {};
    }

    let unsub = null;
    let cancelled = false;

    const applySession = async (sessionUser) => {
      if (cancelled) return;
      setLoading(true);
      const mapped = mapSupabaseUser(sessionUser);
      setUser(mapped);

      if (!mapped?.email) {
        setIsAdmin(false);
        setLoading(false);
        return;
      }

      const cfg = (await fetchConfig(supabase)) || configRef.current || initialConfig;
      const adminSet = new Set((cfg?.adminEmails ?? []).map((x) => String(x || '').toLowerCase()));
      setIsAdmin(adminSet.has(String(mapped.email).toLowerCase()));
      setLoading(false);
    };

    supabase.auth
      .getSession()
      .then(({ data }) => applySession(data?.session?.user ?? null))
      .catch(() => applySession(null));

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session?.user ?? null);
    });
    unsub = data?.subscription;

    return () => {
      cancelled = true;
      try {
        unsub?.unsubscribe?.();
      } catch {}
    };
  }, [authBootKey, configureSupabaseLocal, fetchConfig, isLocalDev]);

  const login = async () => {
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        await configureSupabaseLocal();
        return;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const redirectTo = origin ? `${origin}/auth/callback?next=/sistema` : undefined;
      const { error } = await (getSupabaseClient() || supabase).auth.signInWithOAuth({
        provider: 'google',
        options: redirectTo ? { redirectTo } : undefined,
      });
      if (error) throw error;
    } catch (error) {
      console.error("Login failed:", error);
      const message =
        (error && typeof error === 'object' && 'message' in error && error.message) ||
        error?.error_description ||
        error?.hint ||
        (typeof error === 'string' ? error : '') ||
        '';
      if (String(message).toLowerCase().includes('unsupported provider')) {
        toast.error('Login Google não habilitado no Supabase. Use email ou habilite o provider.');
        const email = typeof window !== 'undefined' ? window.prompt('Digite seu email para receber um link mágico:') : null;
        const normalizedEmail = String(email || '').trim();
        if (!normalizedEmail) return;
        try {
          const supabase = getSupabaseClient();
          if (!supabase) {
            toast.error('Supabase não configurado', {
              description: 'Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.',
            });
            return;
          }
          const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
          const emailRedirectTo = origin ? `${origin}/auth/callback?next=/login` : undefined;
          const { error: otpError } = await supabase.auth.signInWithOtp({
            email: normalizedEmail,
            options: emailRedirectTo ? { emailRedirectTo } : undefined,
          });
          if (otpError) throw otpError;
          toast.success('Link enviado. Verifique seu email.');
        } catch {
          toast.error('Falha ao enviar link por email.');
        }
        return;
      }
      toast.error("Erro ao fazer login: " + (message || 'Erro desconhecido'));
    }
  };

  const logout = async () => {
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        await configureSupabaseLocal();
        return;
      }
      const { error } = await (getSupabaseClient() || supabase).auth.signOut({ scope: 'local' });
      if (error) throw error;
      toast.success('Logout realizado com sucesso!');
    } catch (error) {
      console.error("Logout failed:", error);
      toast.error("Erro ao sair");
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin, loading, config, login, logout }}>
      {children}
      {supabaseSetupOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60">
          <div className="card w-full max-w-xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-lg font-bold text-[var(--app-fg)]">Configurar Supabase (local)</div>
                <div className="text-xs text-[var(--app-text-muted)] mt-1">
                  Cole a URL e a anon key do seu projeto (Project Settings → API).
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost px-3"
                onClick={() => {
                  try {
                    setSupabaseSetupOpen(false);
                  } catch {}
                }}
              >
                Fechar
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">
                  NEXT_PUBLIC_SUPABASE_URL
                </label>
                <input
                  type="text"
                  className="input-field"
                  value={supabaseSetupUrl || ''}
                  onChange={(e) => setSupabaseSetupUrl(e?.target?.value ?? '')}
                  onBlur={(e) => {
                    try {
                      setSupabaseSetupUrl(normalizeSupabaseUrlForStorage(e?.target?.value ?? ''));
                    } catch {}
                  }}
                  placeholder="https://xxxx.supabase.co"
                  autoComplete="off"
                  inputMode="url"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">
                  NEXT_PUBLIC_SUPABASE_ANON_KEY
                </label>
                <textarea
                  className="input-field h-28"
                  value={supabaseSetupAnonKey || ''}
                  onChange={(e) => setSupabaseSetupAnonKey(e?.target?.value ?? '')}
                  onBlur={(e) => {
                    try {
                      setSupabaseSetupAnonKey(String(e?.target?.value ?? '').trim());
                    } catch {}
                  }}
                  placeholder="eyJ..."
                  autoComplete="off"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    try {
                      setSupabaseSetupOpen(false);
                    } catch {}
                  }}
                  disabled={supabaseSetupSaving}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    try {
                      saveSupabaseLocalConfig();
                    } catch {}
                  }}
                  disabled={supabaseSetupSaving}
                >
                  {supabaseSetupSaving ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
