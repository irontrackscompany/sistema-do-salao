import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'fs/promises';
import path from 'path';

const decodeJwtPayload = (jwt) => {
  const parts = String(jwt || '').split('.');
  if (parts.length < 2) return null;
  const payloadB64 = parts[1]
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
  try {
    const json = Buffer.from(payloadB64, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
};

const getServiceClient = () => {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    '';
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    '';

  if (!url || !serviceKey) return null;

  try {
    const parsed = new URL(String(url));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }

  if (String(serviceKey).startsWith('sb_secret_')) {
    try {
      return createClient(url, serviceKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
    } catch {
      return null;
    }
  }

  const payload = decodeJwtPayload(serviceKey);
  const role = payload?.role || null;
  if (role !== 'service_role') return null;
  try {
    return createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  } catch {
    return null;
  }
};

const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

const toIsoDate = (value) => {
  const s = String(value || '');
  if (!s) return '';
  const idx = s.indexOf('T');
  return (idx > 0 ? s.slice(0, idx) : s).slice(0, 10);
};

const getBackupPathCandidates = () => {
  const env = String(process.env.BACKUP_JSON_PATH || '').trim();
  const candidates = [];
  if (env) candidates.push(env);
  candidates.push(path.join(process.cwd(), 'backup_salao_2025-12-28.json'));
  return candidates;
};

const readBackupFichas = async ({ start, end }) => {
  const candidates = getBackupPathCandidates();
  let jsonText = null;
  for (const p of candidates) {
    try {
      jsonText = await readFile(p, 'utf8');
      break;
    } catch {
      jsonText = null;
    }
  }
  if (!jsonText) return null;

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  const raw = Array.isArray(parsed?.collections?.fichas)
    ? parsed.collections.fichas
    : [];

  const rows = raw
    .map((f) => ({
      id: f?.id ?? null,
      client_name: f?.clientName ?? null,
      professional_name: f?.professionalName ?? null,
      date: toIsoDate(f?.date ?? f?.dateTs ?? f?.createdAt),
      time: f?.time ?? '12:00',
      total: typeof f?.total === 'number' ? f.total : Number(f?.total) || 0,
      obs: f?.obs ?? null,
      items: Array.isArray(f?.items) ? f.items : [],
    }))
    .filter((f) => f?.id && isIsoDate(f?.date) && f.date >= start && f.date <= end);

  rows.sort((a, b) => {
    if (a.date !== b.date) return String(a.date).localeCompare(String(b.date));
    return String(a.time || '').localeCompare(String(b.time || ''));
  });

  return rows;
};

export async function POST(req) {
  try {
    const supabase = getServiceClient();
    if (!supabase) {
      return NextResponse.json(
        {
          error:
            'Modo admin indisponível: configure SUPABASE_SERVICE_ROLE_KEY (service_role) no servidor',
        },
        { status: 500 }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (!token) {
      return NextResponse.json({ error: 'Missing token' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const start = body?.start;
    const end = body?.end;
    const preferBackup = !!body?.preferBackup;
    if (!isIsoDate(start) || !isIsoDate(end)) {
      return NextResponse.json({ error: 'Invalid date range' }, { status: 400 });
    }

    const userRes = await supabase.auth.getUser(token);
    const email = userRes?.data?.user?.email || null;
    if (!email) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const cfgRes = await supabase
      .from('app_config')
      .select('admin_emails, card_rates')
      .eq('id', 'general')
      .maybeSingle();

    const cfgEmails = Array.isArray(cfgRes?.data?.admin_emails)
      ? cfgRes.data.admin_emails
      : [];
    const envEmails = String(process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((x) => String(x || '').trim())
      .filter(Boolean);

    const fallbackEmails = ['djmkbrasil@gmail.com'];

    const adminSet = new Set(
      [...cfgEmails, ...envEmails, ...fallbackEmails].map((x) =>
        String(x || '').toLowerCase()
      )
    );
    if (!adminSet.has(String(email).toLowerCase())) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const defaultCardRates = {
      pix: 0,
      dinheiro: 0,
      debito: 0.0199,
      credito_1x: 0.0499,
      credito_2x: 0.0599,
    };

    const cardRatesRaw = cfgRes?.data?.card_rates;
    const cardRates =
      cardRatesRaw && typeof cardRatesRaw === 'object'
        ? cardRatesRaw
        : defaultCardRates;

    if (preferBackup) {
      const backupRows = await readBackupFichas({ start, end });
      if (Array.isArray(backupRows) && backupRows.length) {
        return NextResponse.json({ data: backupRows, cardRates, source: 'backup' });
      }
    }

    const fichasRes = await supabase
      .from('fichas')
      .select('id,client_name,professional_name,date,time,total,obs,items')
      .gte('date', start)
      .lte('date', end)
      .order('date', { ascending: true })
      .order('time', { ascending: true });

    if (fichasRes.error) {
      return NextResponse.json(
        { error: fichasRes.error.message || 'Query failed' },
        { status: 500 }
      );
    }

    return NextResponse.json({ data: fichasRes.data || [], cardRates, source: 'db' });
  } catch (e) {
    const msg =
      (e && typeof e === 'object' && 'message' in e && e.message) ||
      (typeof e === 'string' ? e : 'Unknown error');
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
