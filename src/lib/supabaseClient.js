import { createClient } from '@supabase/supabase-js';

let cachedClient = null;

function normalizeSupabaseUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  let candidate = raw.replace(/\/+$/g, '');

  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?(?:\/.*)?$/i.test(candidate)) {
      candidate = `http://${candidate}`;
    } else if (/^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    }
  }

  try {
    const url = new URL(candidate);
    return url.origin;
  } catch {
    return candidate;
  }
}

export function isValidSupabaseUrl(value) {
  try {
    const normalized = normalizeSupabaseUrl(value);
    const url = new URL(normalized);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeSupabaseUrlForStorage(value) {
  return normalizeSupabaseUrl(value);
}

function readLocalConfig() {
  try {
    if (typeof window === 'undefined') return null;
    const url = window?.localStorage?.getItem?.('supabase:url') || '';
    const key = window?.localStorage?.getItem?.('supabase:anonKey') || '';
    const normalizedUrl = normalizeSupabaseUrl(String(url ?? '').trim());
    const normalizedKey = String(key ?? '').trim();
    if (!normalizedUrl || !normalizedKey) return null;
    if (!isValidSupabaseUrl(normalizedUrl)) return null;
    return { url: normalizedUrl, key: normalizedKey };
  } catch {
    return null;
  }
}

export function setSupabaseLocalConfig({ url, anonKey } = {}) {
  try {
    if (typeof window === 'undefined') return false;
    const normalizedUrl = normalizeSupabaseUrl(String(url ?? '').trim());
    const normalizedKey = String(anonKey ?? '').trim();
    if (!normalizedUrl || !normalizedKey) return false;
    if (!isValidSupabaseUrl(normalizedUrl)) return false;
    window?.localStorage?.setItem?.('supabase:url', normalizedUrl);
    window?.localStorage?.setItem?.('supabase:anonKey', normalizedKey);
    cachedClient = null;
    return true;
  } catch {
    return false;
  }
}

export function clearSupabaseLocalConfig() {
  try {
    if (typeof window === 'undefined') return;
    window?.localStorage?.removeItem?.('supabase:url');
    window?.localStorage?.removeItem?.('supabase:anonKey');
  } catch {
  } finally {
    cachedClient = null;
  }
}

export function getSupabaseClient() {
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

  const local = !url || !key ? readLocalConfig() : null;
  const finalUrl = normalizeSupabaseUrl(String(local?.url ?? url ?? '').trim());
  const finalKey = String(local?.key ?? key ?? '').trim();

  if (!finalUrl || !finalKey) {
    return null;
  }

  if (!isValidSupabaseUrl(finalUrl)) {
    return null;
  }

  try {
    cachedClient = createClient(finalUrl, finalKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return cachedClient;
  } catch {
    cachedClient = null;
    return null;
  }
}
