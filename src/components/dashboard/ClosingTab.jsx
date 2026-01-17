'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Download, Cloud, FolderOpen, Save, FileText, Upload, X, Edit, Trash2, Plus, FileSpreadsheet, FileDown, ChevronDown } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { formatDateBR, formatDateBRForFilename, formatDateTimeBR, parseDateBRToISO } from '@/lib/date';
import jsPDF from 'jspdf';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const SALON_WITHHOLDING_RATE = 0.3;
const MAX_FICHAS_ROWS = 10000;
const DEFAULT_CARD_RATES = {
  pix: 0,
  dinheiro: 0,
  debito: 0.0199,
  credito_1x: 0.0499,
  credito_2x: 0.0599,
};

export default function ClosingTab() {
  const { user, config, isAdmin } = useAuth();
  const [dates, setDates] = useState({ start: '', end: '' });
  const [dateInputs, setDateInputs] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [saving, setSaving] = useState(false);
  const [adminModeNotice, setAdminModeNotice] = useState(null);
  const autoProcessKeyRef = useRef(null);
  const [actionsModal, setActionsModal] = useState({ open: false, type: 'export' });
  const [cloudItems, setCloudItems] = useState([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudSearch, setCloudSearch] = useState('');
  const [isCloudCollapsed, setIsCloudCollapsed] = useState(true);
  const [isMonthlyCollapsed, setIsMonthlyCollapsed] = useState(true);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [jsonPreview, setJsonPreview] = useState(null);
  const [downloadIncludeMeta, setDownloadIncludeMeta] = useState(true);
  const [downloadCompact, setDownloadCompact] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  
  // PDF Recibo Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCollab, setSelectedCollab] = useState(null);
  const [reciboOptions, setReciboOptions] = useState({
    adjustment: '',
    reason: '',
    addToCashFlow: false
  });

  const [paymentsModalOpen, setPaymentsModalOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState('daily');
  const [paymentDateInput, setPaymentDateInput] = useState('');
  const [auxPayment, setAuxPayment] = useState({
    kind: 'daily',
    name: '',
    paymentDate: '',
    dailyRate: '',
    days: 1,
    percent: '',
    periodStart: '',
    periodEnd: '',
    grossBase: 0,
    description: '',
    addToCashFlow: false
  });

  const [advanceSingle, setAdvanceSingle] = useState({
    paymentDate: '',
    collabName: '',
    value: '',
    description: '',
    addToCashFlow: true,
    deductInClosing: true,
  });

  // Edit Fichas Modal State
  const [editListModalOpen, setEditListModalOpen] = useState(false);
  const [collabFichas, setCollabFichas] = useState([]);
  const [editingFicha, setEditingFicha] = useState(null); // If not null, shows edit form
  const [editingFichaDateInput, setEditingFichaDateInput] = useState('');

  const maskDateInput = (raw) => {
    const s = String(raw ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDateBR(s, '');
    const digits = s.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };


  useEffect(() => {
    // Logic: Start of week (Monday) to Today
    const today = new Date();
    const day = today.getDay(); // 0 (Sun) - 6 (Sat)
    // Adjust to Monday: If Sunday(0), go back 6 days. If Mon(1), go back 0 days.
    const diff = today.getDate() - day + (day === 0 ? -6 : 1);
    
    const start = new Date(today);
    start.setDate(diff);
    
    const formatDate = (d) => {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };
    
    setDates({
      start: formatDate(start),
      end: formatDate(today)
    });
  }, []);

  useEffect(() => {
    setDateInputs((prev) => {
      const next = {
        start: formatDateBR(dates?.start, ''),
        end: formatDateBR(dates?.end, ''),
      };
      if (prev?.start === next.start && prev?.end === next.end) return prev;
      return next;
    });
  }, [dates?.start, dates?.end]);

  useEffect(() => {
    const rawDate = paymentMode === 'advance' ? advanceSingle?.paymentDate : auxPayment?.paymentDate;
    const next = formatDateBR(rawDate, '');
    setPaymentDateInput((prev) => (prev === next ? prev : next));
  }, [paymentMode, auxPayment?.paymentDate, advanceSingle?.paymentDate]);

  useEffect(() => {
    const next = formatDateBR(editingFicha?.date, '');
    setEditingFichaDateInput((prev) => (prev === next ? prev : next));
  }, [editingFicha?.date]);

  const coerceCardRates = useCallback((rates) => {
    const src = rates && typeof rates === 'object' ? rates : null;
    const out = { ...DEFAULT_CARD_RATES };
    if (!src) return out;
    Object.keys(out).forEach((k) => {
      const v = src?.[k];
      out[k] = Number.isFinite(Number(v)) ? Number(v) : out[k];
    });
    return out;
  }, []);

  const normalizePaymentMethodKey = useCallback((method) => {
    const raw = String(method ?? '').trim();
    if (!raw) return '';
    const collapsed = raw.replace(/\s+/g, ' ');
    const deAccented = collapsed.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const lower = deAccented.toLowerCase();

    if (lower.includes('pix')) return 'pix';
    if (lower.includes('dinheiro')) return 'dinheiro';
    if (lower.includes('debito')) return 'debito';

    if (lower.includes('credito') || lower.includes('credit')) {
      if (/(\b2\b|2x|2\s*x)/.test(lower)) return 'credito_2x';
      if (/(\b1\b|1x|1\s*x|avista|a vista)/.test(lower)) return 'credito_1x';
      const normalized = lower
        .replace(/[^\w]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (normalized === 'credito_2x') return 'credito_2x';
      if (normalized === 'credito_1x') return 'credito_1x';
      return 'credito_1x';
    }

    return lower
      .replace(/[^\w]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }, []);

  const normalizeProfessionalKey = useCallback((name) => {
    const raw = String(name ?? '');
    const cleaned = raw
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .trim();
    if (!cleaned) return 'desconhecido';
    const collapsed = cleaned.replace(/\s+/g, ' ');
    const deAccented = collapsed.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const strict = deAccented
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, '_');
    return strict || 'desconhecido';
  }, []);

  const formatProfessionalDisplayName = useCallback((name) => {
    const raw = String(name ?? '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
    if (!raw) return 'Desconhecido';
    const lowerWords = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
    return raw
      .split(' ')
      .filter(Boolean)
      .map((part, idx) => {
        const p = String(part);
        if (/^[A-Z0-9]{2,}$/.test(p)) return p;
        const lower = p.toLowerCase();
        if (idx > 0 && lowerWords.has(lower)) return lower;
        return lower ? `${lower[0].toUpperCase()}${lower.slice(1)}` : '';
      })
      .join(' ')
      .trim();
  }, []);

  const calculateData = useCallback(
    (fichas, ratesInput, extraAdvancePayments = []) => {
      const collabs = {};
      const products = [];
      let gross = 0;
      let fees = 0;

      const cardRates = coerceCardRates(ratesInput);

      const parseCurrency = (s) => {
        if (!s) return 0;
        const n = s
          .replace(/–/g, '-')
          .replace(/[^\d,.-]/g, '')
          .replace(/\.(?=\d{3})/g, '')
          .replace(',', '.');
        const v = parseFloat(n);
        return isNaN(v) ? 0 : v;
      };
      const extractAdvances = (text) => {
        if (!text) return 0;
        const t = String(text).toLowerCase();
        const kw = /\b(?:sinal|adiantamento|vale)\b/g;
        let sum = 0;
        let m;
        while ((m = kw.exec(t))) {
          const idx = m.index;
          const after = t.slice(idx + m[0].length, idx + m[0].length + 40);
          const before = t.slice(Math.max(0, idx - 40), idx);
          const findNum = (s) => {
            const matches = [...s.matchAll(/([+-]?\s*\d+(?:[.,]\d{2})?)/g)];
            if (!matches.length) return null;
            const raw = matches[0][1].replace(/\s+/g, '');
            return parseCurrency(raw);
          };
          let val = findNum(after);
          if (val === null) {
            const matches = [...before.matchAll(/([+-]?\s*\d+(?:[.,]\d{2})?)/g)];
            if (matches.length) {
              const raw = matches[matches.length - 1][1].replace(/\s+/g, '');
              val = parseCurrency(raw);
            }
          }
          if (val) sum += Math.abs(val);
        }
        return sum;
      };

      (Array.isArray(fichas) ? fichas : []).forEach((f) => {
        const profRaw = f?.professionalName;
        const profKey = normalizeProfessionalKey(profRaw);
        if (!collabs[profKey]) {
          collabs[profKey] = {
            key: profKey,
            name: formatProfessionalDisplayName(profRaw),
            total: 0,
            items: [],
            obsList: [],
            advances: 0,
            advanceDetails: [],
            fichas: [],
          };
        }

        collabs[profKey].fichas.push(f);

        if (f?.obs) {
          collabs[profKey].obsList.push(
            `${formatDateBR(f?.date, 'Data inválida')} (${f?.clientName ?? ''}): ${f.obs}`
          );
          const advSum = extractAdvances(f.obs);
          if (advSum) {
            collabs[profKey].advances += advSum;
            collabs[profKey].advanceDetails.push({
              date: f?.date,
              clientName: f?.clientName,
              obs: f?.obs,
              value: advSum,
            });
          }
        }

        const items = Array.isArray(f?.items) ? f.items : [];
        items.forEach((i) => {
          const value = Number(i?.value) || 0;
          const methodKey = normalizePaymentMethodKey(i?.method);
          const feeRate = Number(cardRates?.[methodKey]) || 0;
          const fee = value * feeRate;
          fees += fee;
          gross += value;

          const type = String(i?.type ?? '');
          if (type === 'servico' || !type || type === 'service') {
            collabs[profKey].total += value;
            collabs[profKey].items.push({
              c: f?.clientName,
              s: i?.name || '-',
              v: value,
              m: methodKey || String(i?.method ?? ''),
              d: f?.date,
            });
          } else {
            products.push({ p: i?.name || '-', s: collabs[profKey].name, c: f?.clientName, v: value, d: f?.date });
          }
        });
      });

      (Array.isArray(extraAdvancePayments) ? extraAdvancePayments : []).forEach((p) => {
        const collabName = String(p?.collabName || '').trim();
        const profKey = normalizeProfessionalKey(collabName);
        const value = Number(p?.value) || 0;
        if (!collabName || !(value > 0)) return;

        if (!collabs[profKey]) {
          collabs[profKey] = {
            key: profKey,
            name: formatProfessionalDisplayName(collabName),
            total: 0,
            items: [],
            obsList: [],
            advances: 0,
            advanceDetails: [],
            fichas: [],
          };
        }

        collabs[profKey].advances += value;
        collabs[profKey].advanceDetails.push({
          date: p?.date || '',
          clientName: '',
          obs: p?.desc || 'Vale (lote)',
          value,
        });
      });

      let paidToStaff = 0;
      Object.values(collabs).forEach((c) => {
        const share = c.total * SALON_WITHHOLDING_RATE;
        const pay = c.total - share - c.advances;
        paidToStaff += pay;
      });

      const net = gross - paidToStaff - fees;
      setReport({ start: dates.start, end: dates.end, gross, fees, net, collabs, products, paidToStaff });
    },
    [coerceCardRates, dates.end, dates.start, formatProfessionalDisplayName, normalizePaymentMethodKey, normalizeProfessionalKey]
  );

  const normalizeLoadedReport = (r) => {
    try {
      if (!r || typeof r !== 'object') return r;

      const toFinite = (value, fallback = 0) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
      };

      const { paid_to_staff, ...rest } = r;

      const gross = toFinite(rest?.gross, 0);
      const fees = toFinite(rest?.fees, 0);
      const paidToStaff = toFinite(rest?.paidToStaff ?? paid_to_staff, 0);
      const net = Number.isFinite(Number(rest?.net)) ? Number(rest.net) : gross - fees - paidToStaff;

      const collabs = rest?.collabs && typeof rest.collabs === 'object' ? rest.collabs : {};
      const merged = {};
      Object.entries(collabs).forEach(([k, v]) => {
        const current = v && typeof v === 'object' ? v : {};
        const rawName = current?.name ?? k;
        const key = normalizeProfessionalKey(rawName);
        const name = formatProfessionalDisplayName(rawName);
        if (!merged[key]) {
          merged[key] = {
            key,
            name,
            total: 0,
            items: [],
            obsList: [],
            advances: 0,
            advanceDetails: [],
            fichas: [],
          };
        }
        merged[key].total += toFinite(current?.total, 0);
        merged[key].advances += toFinite(current?.advances, 0);
        merged[key].items.push(...(Array.isArray(current?.items) ? current.items : []));
        merged[key].obsList.push(...(Array.isArray(current?.obsList) ? current.obsList : []));
        merged[key].advanceDetails.push(...(Array.isArray(current?.advanceDetails) ? current.advanceDetails : []));
        merged[key].fichas.push(...(Array.isArray(current?.fichas) ? current.fichas : []));
      });

      const normalizedProducts = Array.isArray(rest?.products)
        ? rest.products.map((p) => {
            const rawName = p?.s ?? '';
            const key = normalizeProfessionalKey(rawName);
            const name = merged[key]?.name ?? formatProfessionalDisplayName(rawName);
            return { ...p, s: name };
          })
        : [];

      return {
        ...rest,
        gross,
        fees,
        net,
        paidToStaff,
        collabs: merged,
        products: normalizedProducts,
      };
    } catch {
      return r;
    }
  };

  const closeActionsModal = () => {
    setActionsModal((prev) => ({ ...prev, open: false }));
  };

  const getErrorInfo = (error) => {
    const info = {
      message: null,
      code: null,
      details: null,
      hint: null,
      status: null,
      name: null,
      raw: null,
    };

    try {
      if (!error) return info;
      if (typeof error === 'string') return { ...info, message: error };
      if (typeof error === 'object') {
        info.name = error?.name ?? null;
        info.message =
          (typeof error?.message === 'string' && error.message) ||
          (typeof error?.error_description === 'string' && error.error_description) ||
          null;
        info.code = error?.code ?? null;
        info.details = error?.details ?? null;
        info.hint = error?.hint ?? null;
        info.status = error?.status ?? null;
        try {
          const raw = {};
          Object.getOwnPropertyNames(error).forEach((k) => {
            raw[k] = error[k];
          });
          info.raw = raw;
        } catch {
          info.raw = null;
        }
        if (!info.message) {
          try {
            const json = JSON.stringify(error);
            if (json && json !== '{}' && json !== '[]') info.message = json;
          } catch {}
        }
      }
    } catch {}

    return info;
  };

  const saveMonthly = async () => {
    closeActionsModal();
    try {
      if (!user) return toast.error('Faça login.');
      if (!isAdmin) return toast.error('Apenas administradores podem salvar.');
      if (!report) return toast.error('Nada processado');
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase não configurado.');

      const startISO = parseDateBRToISO(report?.start) || report?.start || '';
      const endISO = parseDateBRToISO(report?.end) || report?.end || '';
      if (!startISO || !endISO) return toast.error('Período inválido');

      const id = `${startISO}_${endISO}`;
      const name = `Fechamento Mensal ${formatDateBR(startISO)} a ${formatDateBR(endISO)}`;
      const normalized = normalizeLoadedReport(report);
      const { paidToStaff, paid_to_staff, ...rest } = normalized && typeof normalized === 'object' ? normalized : {};
      const paidToStaffValue = Number.isFinite(Number(paidToStaff))
        ? Number(paidToStaff)
        : Number.isFinite(Number(paid_to_staff))
          ? Number(paid_to_staff)
          : 0;
      const payload = {
        id,
        name,
        ...rest,
        start: startISO,
        end: endISO,
        paid_to_staff: paidToStaffValue,
      };
      const { error } = await supabase.from('fechamentos_mensais').upsert(payload);
      if (error) throw error;
      toast.success('Salvo em Fechamentos Mensais');
    } catch (error) {
      const info = getErrorInfo(error);
      console.error('Falha ao salvar mensal:', info);
      toast.error(info?.message ? `Falha ao salvar mensal: ${info.message}` : 'Falha ao salvar mensal');
    }
  };

  const processReport = useCallback(async () => {
    if (!user) return toast.error('Faça login.');
    if (!isAdmin) return toast.error('Apenas administradores podem processar o fechamento.');
    if (!dates?.start || !dates?.end) return toast.error('Selecione as datas.');

    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase não configurado');

      setAdminModeNotice(null);

      let rows = [];
      let adminApiFailed = false;
      let adminApiErrorMessage = null;
      let adminCardRates = null;

      const tokenRes = await supabase.auth.getSession();
      const token = tokenRes?.data?.session?.access_token || null;

      if (!token) {
        toast.error('Sessão inválida. Faça login novamente.');
        return;
      }

      try {
        const resp = await fetch('/api/admin/fichas', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ start: dates.start, end: dates.end, preferBackup: true }),
        });

        if (resp.ok) {
          const payload = await resp.json().catch(() => ({}));
          rows = Array.isArray(payload?.data) ? payload.data : [];
          adminCardRates = payload?.cardRates && typeof payload.cardRates === 'object' ? payload.cardRates : null;
        } else {
          const payload = await resp.json().catch(() => ({}));
          const msg =
            (payload && typeof payload === 'object' && 'error' in payload && payload.error) || `HTTP ${resp.status}`;
          throw new Error(String(msg));
        }
      } catch (e) {
        adminApiFailed = true;
        rows = [];
        adminApiErrorMessage =
          (e && typeof e === 'object' && 'message' in e && e.message) || 'Falha ao buscar fichas no modo admin.';
      }

      if (rows.length === 0 && adminApiFailed) {
        const { data, error } = await supabase
          .from('fichas')
          .select('*')
          .gte('date', dates.start)
          .lte('date', dates.end)
          .order('date', { ascending: true })
          .order('time', { ascending: true })
          .range(0, MAX_FICHAS_ROWS - 1);
        if (error) throw error;
        rows = Array.isArray(data) ? data : [];

        let warning = '';
        if (rows.length >= MAX_FICHAS_ROWS) {
          warning = `Limite de ${MAX_FICHAS_ROWS} registros atingido; período pode estar incompleto.`;
        }
        if (warning) setAdminModeNotice(warning);
      }

      const fichas = rows.map((r) => ({
        id: r?.id,
        clientName: r?.client_name || '',
        professionalName: r?.professional_name || 'Desconhecido',
        date: r?.date || '',
        time: r?.time || '12:00',
        total: Number(r?.total) || 0,
        obs: r?.obs || '',
        items: Array.isArray(r?.items) ? r.items : [],
      }));

      if (fichas.length === 0) {
        setReport(null);
        toast.info('Nenhum dado encontrado neste período.');
        return;
      }

      let extraAdvancePayments = [];
      try {
        const expensesRes = await supabase
          .from('expenses')
          .select('id, date, desc, value, meta')
          .eq('meta->>kind', 'collab_advance_payment')
          .eq('meta->>periodStart', dates.start)
          .eq('meta->>periodEnd', dates.end);
        if (expensesRes.error) throw expensesRes.error;
        const expRows = Array.isArray(expensesRes.data) ? expensesRes.data : [];
        extraAdvancePayments = expRows
          .map((e) => ({
            id: e?.id,
            date: e?.date,
            desc: e?.desc,
            value: Number(e?.value) || 0,
            collabName: e?.meta?.collabName || '',
          }))
          .filter((x) => x?.collabName && (Number(x?.value) || 0) > 0);
      } catch (e) {
        try {
          const fallbackRes = await supabase
            .from('expenses')
            .select('id, date, desc, value')
            .gte('date', dates.start)
            .lte('date', dates.end)
            .ilike('desc', '%[VALE|period=%');
          if (fallbackRes.error) throw fallbackRes.error;

          const expRows = Array.isArray(fallbackRes.data) ? fallbackRes.data : [];
          extraAdvancePayments = expRows
            .map((e) => {
              const rawDesc = String(e?.desc || '');
              const m = rawDesc.match(/^\s*Vale\s*-\s*(.+?)\s*(?:\(|\[VALE\|period=)/i);
              const collabName = m?.[1] ? String(m[1]).trim() : '';
              return {
                id: e?.id,
                date: e?.date,
                desc: rawDesc,
                value: Number(e?.value) || 0,
                collabName,
              };
            })
            .filter((x) => x?.collabName && (Number(x?.value) || 0) > 0);
        } catch (fallbackError) {
          console.error('Error loading advance payments:', fallbackError);
        }
      }

      const rates = coerceCardRates(adminCardRates ?? config?.cardRates);
      calculateData(fichas, rates, extraAdvancePayments);
    } catch (error) {
      const details = {
        message:
          (error && typeof error === 'object' && 'message' in error && error.message) ||
          error?.error_description ||
          error?.details ||
          error?.hint ||
          (typeof error === 'string' ? error : null),
        code: error?.code ?? null,
        status: error?.status ?? null,
      };
      console.error('Error generating report:', details);
      const msg = details.message || 'Erro desconhecido';
      const isPermission =
        String(details.code || '').toLowerCase() === '42501' ||
        String(msg).toLowerCase().includes('permission') ||
        String(msg).toLowerCase().includes('not allowed');
      if (isPermission) {
        toast.error('Sem permissão para ler fichas. Verifique RLS/policies no Supabase.');
        return;
      }
      toast.error('Erro ao processar: ' + msg);
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin, dates?.start, dates?.end, config?.cardRates, coerceCardRates, calculateData]);

  useEffect(() => {
    if (!user) return;
    if (!dates.start || !dates.end) return;

    const key = `${user.uid || ''}|${dates.start}|${dates.end}`;
    const lastKeyRef = autoProcessKeyRef;
    if (lastKeyRef.current !== key) {
      lastKeyRef.current = key;
      processReport();
    }
  }, [user, dates.start, dates.end, processReport]);

  const createId = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(16).slice(2)}`;

  const isMissingMetaColumnError = (error) => {
    const info = getErrorInfo(error);
    const msg = String(info?.message || '').toLowerCase();
    return msg.includes('meta') && (msg.includes('column') || msg.includes('schema cache') || msg.includes('does not exist'));
  };

  const insertExpenseWithMetaFallback = async ({ supabase, payload, fallbackDescSuffix }) => {
    const res = await supabase.from('expenses').insert(payload);
    if (!res?.error) return { usedFallback: false };
    if (!isMissingMetaColumnError(res.error)) throw res.error;

    const src = payload && typeof payload === 'object' ? payload : {};
    const { meta, ...rest } = src;
    const baseDesc = String(rest?.desc || '').trim();
    const suffix = String(fallbackDescSuffix || '').trim();
    const desc = `${baseDesc}${suffix ? ` ${suffix}` : ''}`.trim();

    const retryRes = await supabase.from('expenses').insert({ ...rest, desc });
    if (retryRes?.error) throw retryRes.error;
    return { usedFallback: true };
  };

  const openPaymentsModal = () => {
    if (!isAdmin) return toast.error('Apenas administradores.');
    const today = new Date().toISOString().split('T')[0];
    setPaymentMode('daily');
    setAuxPayment({
      kind: 'daily',
      name: '',
      paymentDate: today,
      dailyRate: '',
      days: 1,
      percent: '',
      periodStart: dates?.start || today,
      periodEnd: dates?.end || today,
      grossBase: 0,
      description: '',
      addToCashFlow: false,
    });
    setPaymentDateInput(formatDateBR(today, ''));
    setPaymentsModalOpen(true);
  };

  const confirmAdvanceSingle = async () => {
    if (!user) return toast.error('Faça login.');
    if (!isAdmin) return toast.error('Apenas administradores.');
    if (!dates?.start || !dates?.end) return toast.error('Selecione as datas do fechamento.');

    const paymentDate = String(advanceSingle?.paymentDate || '').trim();
    if (!paymentDate) return toast.error('Informe a data do pagamento.');

    const rawName = String(advanceSingle?.collabName || '').trim();
    if (!rawName) return toast.error('Informe o nome do colaborador.');

    const value = parseFloat(String(advanceSingle?.value ?? '').replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) return toast.error('Informe um valor válido (maior que 0).');

    if (!advanceSingle?.addToCashFlow) {
      toast.error('Marque "Lançar saída no Fluxo de Caixa" para registrar os vales.');
      return;
    }

    const desc = String(advanceSingle?.description || '').trim();
    const shouldDeduct = !!advanceSingle?.deductInClosing;
    const normalizedNameKey = normalizeProfessionalKey(rawName);
    const collabs = Object.values(report?.collabs ?? []);
    const matched = collabs.find((c) => String(c?.key || '') === normalizedNameKey);
    const collabName = matched?.name ? String(matched.name) : rawName;

    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase não configurado.');

      const marker = shouldDeduct ? `[VALE|period=${dates.start}..${dates.end}]` : '[VALE]';
      const payload = {
        id: createId(),
        date: paymentDate,
        desc: `Vale - ${collabName}${desc ? ` (${desc})` : ''}`,
        category: 'pessoal',
        type: 'out',
        value,
        meta: {
          kind: 'collab_advance_payment',
          collabName,
          periodStart: shouldDeduct ? dates.start : null,
          periodEnd: shouldDeduct ? dates.end : null,
        },
        created_at: new Date().toISOString(),
      };

      await insertExpenseWithMetaFallback({ supabase, payload, fallbackDescSuffix: marker });

      toast.success('Vale lançado!');
      setPaymentsModalOpen(false);
      processReport();
    } catch (error) {
      const info = getErrorInfo(error);
      console.error('Error inserting advance single:', info);
      const msg = String(info?.message || '').trim();
      toast.error(msg ? `Erro ao lançar vale: ${msg}` : 'Erro ao lançar vale.');
    }
  };

  const fetchAllFromTable = async (table) => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase não configurado');
    const { data, error } = await supabase.from(table).select('*');
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  };

  const exportMonthlyCSV = async () => {
    if (!report) return toast.error('Nada processado');
    try {
      const start = dates.start;
      const end = dates.end;
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const expensesRes = await supabase
        .from('expenses')
        .select('*')
        .gte('date', start)
        .lte('date', end);
      if (expensesRes.error) throw expensesRes.error;

      const expenseRows = (Array.isArray(expensesRes.data) ? expensesRes.data : []).map((e) => ({
        date: e?.date,
        desc: e?.desc,
        category: e?.category || 'outros',
        type: e?.type || 'out',
        method: '-',
        value: e?.value,
      }));

      const rows = [];
      Object.values(report?.collabs ?? {}).forEach((c) => {
        c.items.forEach((it) => {
          rows.push({ date: it.d, desc: `Serviço: ${it.s} (${it.c})`, category: 'Serviços', type: 'in', method: it.m, value: it.v });
        });
        if (c.advances && c.advances > 0) {
          rows.push({ date: end, desc: `Adiantamentos/Sinais - ${c.name}`, category: 'pessoal', type: 'out', method: '-', value: c.advances });
        }
        const share = c.total * SALON_WITHHOLDING_RATE;
        const pay = c.total - share - c.advances;
        if (pay > 0) {
          rows.push({ date: end, desc: `Pgto Profissional - ${c.name}`, category: 'pessoal', type: 'out', method: '-', value: pay });
        }
      });

      (Array.isArray(report?.products) ? report.products : []).forEach((p) => {
        rows.push({ date: p.d, desc: `Venda: ${p.p} (${p.c})`, category: 'Vendas', type: 'in', method: '-', value: p.v });
      });

      const all = [...rows, ...expenseRows];
      all.sort((a, b) => new Date(a.date) - new Date(b.date));

      const header = ['data', 'descricao', 'categoria', 'tipo', 'metodo', 'valor'];
      const csvBody = all.map(r => [formatDateBR(r?.date, ''), r.desc, r.category, r.type, r.method, r.value].map((x) => {
        const s = String(x ?? '');
        return s.includes(',') ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(',')).join('\n');
      const csv = header.join(',') + '\n' + csvBody;

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `livro_caixa_${formatDateBRForFilename(start)}_a_${formatDateBRForFilename(end)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('CSV gerado');
    } catch (e) {
      console.error(e);
      toast.error('Falha ao gerar CSV');
    }
  };

  const handleFullBackup = async () => {
    if (!user) {
      toast.error('Faça login.');
      return;
    }
    if (!isAdmin) {
      toast.error('Apenas administradores podem gerar backup.');
      return;
    }
    if (backupLoading) {
      return;
    }
    setBackupLoading(true);
    try {
      const [
        clientes,
        agenda,
        fichas,
        expenses,
        estoque,
        fechamentosSemanais,
        fechamentosMensais,
      ] = await Promise.all([
        fetchAllFromTable('clientes'),
        fetchAllFromTable('agenda'),
        fetchAllFromTable('fichas'),
        fetchAllFromTable('expenses'),
        fetchAllFromTable('estoque'),
        fetchAllFromTable('fechamentos_semanais'),
        fetchAllFromTable('fechamentos_mensais'),
      ]);

      const payload = {
        version: 1,
        appId: null,
        exportedAt: new Date().toISOString(),
        collections: {
          clientes,
          agenda,
          fichas,
          expenses,
          estoque,
          fechamentosSemanais,
          fechamentosMensais,
        },
      };

      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_salao_${formatDateBRForFilename(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Backup exportado com sucesso.');
    } catch (error) {
      console.error('Error generating backup:', error);
      toast.error('Erro ao gerar backup. Tente novamente.');
    } finally {
      setBackupLoading(false);
    }
  };

  const exportMonthlyPDF = () => {
    if (!report) return toast.error('Nada processado');
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Relatório Contábil Mensal', 10, 20);
    doc.setFontSize(11);
    doc.text(`Período: ${formatDateBR(report?.start)} a ${formatDateBR(report?.end)}`, 10, 28);
    doc.line(10, 32, 200, 32);

    const methodTotals = {};
    Object.values(report?.collabs ?? {}).forEach(c => {
      c.items.forEach(it => {
        methodTotals[it.m] = (methodTotals[it.m] || 0) + it.v;
      });
    });

    let y = 40;
    doc.setFontSize(12);
    doc.text('Resumo', 10, y); y += 6;
    doc.setFontSize(10);
    doc.text(`Bruto: R$ ${Number(report?.gross ?? 0).toFixed(2)}`, 10, y); y += 5;
    doc.text(`Taxas cartão (est.): - R$ ${Number(report?.fees ?? 0).toFixed(2)}`, 10, y); y += 5;
    doc.text(`Pagamentos profissionais: - R$ ${Number(report?.paidToStaff ?? 0).toFixed(2)}`, 10, y); y += 5;
    doc.text(`Líquido salão: R$ ${Number(report?.net ?? 0).toFixed(2)}`, 10, y); y += 8;

    doc.text('Por método de pagamento', 10, y); y += 6;
    Object.entries(methodTotals).forEach(([m, v]) => { doc.text(`${m}: R$ ${v.toFixed(2)}`, 10, y); y += 5; });
    y += 4;
    doc.line(10, y, 200, y); y += 8;

    doc.setFontSize(12);
    doc.text('Por profissional', 10, y); y += 6;
    doc.setFontSize(10);
    Object.values(report?.collabs ?? {}).forEach(c => {
      const share = c.total * SALON_WITHHOLDING_RATE;
      const pay = c.total - share - c.advances;
      if (y > 280) { doc.addPage(); y = 20; }
      doc.text(`${c.name}`, 10, y);
      doc.text(`Bruto: R$ ${c.total.toFixed(2)} | Retenção: R$ ${share.toFixed(2)} | Vales: R$ ${c.advances.toFixed(2)} | Líquido: R$ ${pay.toFixed(2)}`, 10, y+5);
      y += 10;
    });

    doc.save(`resumo_mensal_${formatDateBRForFilename(report?.start)}_a_${formatDateBRForFilename(report?.end)}.pdf`);
    toast.success('PDF gerado');
  };

  const openReceiptModal = (collabKey) => {
      setSelectedCollab(collabKey);
      setReciboOptions({ adjustment: '', reason: '', addToCashFlow: false });
      setModalOpen(true);
  };

  const openAuxPaymentModal = () => {
    openPaymentsModal();
  };

  const handleAuxFileAndGenerate = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      generateAuxPaymentPDF(result);
    };
    reader.readAsDataURL(file);
  };

  const generateAuxPaymentPDF = async (receiptImg = null) => {
    if (!user) return toast.error('Faça login.');

    const kind = String(auxPayment?.kind || 'daily');
    const name = (auxPayment?.name || '').trim();
    const paymentDate = auxPayment?.paymentDate || '';
    const dailyRate = parseFloat(String(auxPayment?.dailyRate ?? '').replace(',', '.'));
    const days = parseInt(String(auxPayment?.days ?? 1), 10);
    const percent = parseFloat(String(auxPayment?.percent ?? '').replace(',', '.'));
    const periodStart = String(auxPayment?.periodStart || '').trim();
    const periodEnd = String(auxPayment?.periodEnd || '').trim();

    if (!name) return toast.error('Informe o nome.');
    if (!paymentDate) return toast.error('Informe a data do pagamento.');

    let grossBase = 0;
    let total = 0;

    if (kind === 'daily') {
      if (!Number.isFinite(dailyRate) || dailyRate <= 0) return toast.error('Informe o valor da diária.');
      if (!Number.isFinite(days) || days < 1) return toast.error('Informe a quantidade de dias.');
      total = dailyRate * days;
    } else if (kind === 'manager') {
      if (!periodStart || !periodEnd) return toast.error('Selecione o período.');
      if (periodStart > periodEnd) return toast.error('O início não pode ser maior que o fim.');
      if (!Number.isFinite(percent) || percent <= 0) return toast.error('Informe a porcentagem.');
      if (percent > 100) return toast.error('A porcentagem não pode ser maior que 100.');

      const reportGross =
        report &&
        report?.start === periodStart &&
        report?.end === periodEnd &&
        Number.isFinite(Number(report?.gross))
          ? Number(report.gross)
          : null;

      if (Number.isFinite(reportGross) && reportGross > 0) {
        grossBase = reportGross;
        setAuxPayment((prev) => ({ ...prev, grossBase }));
      } else {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error('Supabase não configurado.');

        const { data, error } = await supabase
          .from('fichas')
          .select('items,total')
          .gte('date', periodStart)
          .lte('date', periodEnd)
          .order('date', { ascending: false })
          .limit(MAX_FICHAS_ROWS);
        if (error) throw error;

        const rows = Array.isArray(data) ? data : [];
        grossBase = rows.reduce((sum, row) => {
          const items = Array.isArray(row?.items) ? row.items : [];
          if (items.length > 0) {
            const itemsSum = items.reduce((s, it) => s + (Number(it?.value) || 0), 0);
            return sum + itemsSum;
          }
          return sum + (Number(row?.total) || 0);
        }, 0);

        setAuxPayment((prev) => ({ ...prev, grossBase }));
      } catch (e) {
        console.error('Error computing manager gross base:', e);
        return toast.error('Erro ao calcular bruto do período.');
      }
      }

      total = (grossBase * percent) / 100;
      if (!(total > 0)) return toast.error('Valor calculado inválido.');
    } else {
      return toast.error('Tipo de pagamento inválido.');
    }

    const desc = (auxPayment?.description || '').trim();

    if (auxPayment?.addToCashFlow) {
      try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error('Supabase não configurado.');
        const id = createId();
        const payload = {
          id,
          date: paymentDate,
          desc:
            kind === 'manager'
              ? `Pagamento Avulso (Gestão) - ${name}${desc ? ` (${desc})` : ''}`
              : `Pagamento Avulso (Diária) - ${name}${desc ? ` (${desc})` : ''}`,
          category: 'pessoal',
          type: 'out',
          value: total,
          meta: {
            kind: kind === 'manager' ? 'manager_commission' : 'aux_daily',
            dailyRate: kind === 'daily' ? dailyRate : undefined,
            days: kind === 'daily' ? days : undefined,
            percent: kind === 'manager' ? percent : undefined,
            periodStart: kind === 'manager' ? periodStart : undefined,
            periodEnd: kind === 'manager' ? periodEnd : undefined,
            grossBase: kind === 'manager' ? grossBase : undefined,
          },
          created_at: new Date().toISOString(),
        };
        await insertExpenseWithMetaFallback({ supabase, payload, fallbackDescSuffix: '' });
        toast.success('Lançado no Fluxo de Caixa!');
      } catch (error) {
        const info = getErrorInfo(error);
        console.error('Error adding aux payment to cash flow:', info);
        toast.error('Erro ao lançar no caixa.');
      }
    }

    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('Espaço Fran Kokott', 10, 20);
    doc.setFontSize(12);
    doc.text(`Recibo de Pagamento - ${name}`, 10, 30);
    doc.text(`Data do pagamento: ${formatDateBR(paymentDate)}`, 10, 36);
    doc.line(10, 40, 200, 40);

    let y = 50;
    doc.setFontSize(11);
    doc.text('Tipo:', 10, y);
    doc.text(kind === 'manager' ? 'Comissão (Gestor)' : 'Diária (Avulso)', 150, y, { align: 'right' });
    y += 8;

    if (kind === 'daily') {
      doc.text(`Quantidade de dias:`, 10, y);
      doc.text(String(days), 150, y, { align: 'right' });
      y += 8;

      doc.text('Valor da diária:', 10, y);
      doc.text(`R$ ${dailyRate.toFixed(2)}`, 150, y, { align: 'right' });
      y += 8;
    } else {
      doc.text('Período:', 10, y);
      doc.text(`${formatDateBR(periodStart)} a ${formatDateBR(periodEnd)}`, 150, y, { align: 'right' });
      y += 8;

      doc.text('% do bruto:', 10, y);
      doc.text(`${Number.isFinite(percent) ? percent.toFixed(2) : '0.00'}%`, 150, y, { align: 'right' });
      y += 8;

      doc.text('Bruto do período:', 10, y);
      doc.text(`R$ ${grossBase.toFixed(2)}`, 150, y, { align: 'right' });
      y += 8;
    }

    if (desc) {
      const lines = doc.splitTextToSize(desc, 140);
      doc.text('Observação:', 10, y);
      doc.text(lines, 10, y + 5);
      y += 5 + (lines.length * 4.5) + 3;
    }

    doc.line(10, y, 160, y);
    y += 10;

    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text('Total pago:', 10, y);
    doc.text(`R$ ${total.toFixed(2)}`, 150, y, { align: 'right' });
    doc.setFont(undefined, 'normal');

    if (receiptImg) {
      doc.addPage();
      doc.setFontSize(14);
      doc.setFont(undefined, 'bold');
      doc.text('Comprovante Pix Anexado', 10, 20);

      try {
        const pdfWidth = doc.internal.pageSize.getWidth();
        const pdfHeight = doc.internal.pageSize.getHeight();
        const margin = 10;
        const maxWidth = pdfWidth - (margin * 2);
        const maxHeight = pdfHeight - 40;

        const imgProps = doc.getImageProperties(receiptImg);
        const ratio = imgProps.width / imgProps.height;

        let w = maxWidth;
        let h = w / ratio;

        if (h > maxHeight) {
          h = maxHeight;
          w = h * ratio;
        }

        const match = receiptImg.match(/^data:image\/(png|jpe?g)/i);
        const fmt = match?.[1]?.toLowerCase() === 'png' ? 'PNG' : 'JPEG';
        doc.addImage(receiptImg, fmt, margin, 30, w, h);
      } catch (e) {
        console.error('Error adding image to aux PDF', e);
        doc.text('Erro ao anexar imagem do comprovante.', 10, 40);
      }
    }

    doc.save(`recibo_pagamento_${name}_${paymentDate}.pdf`);
    setAuxModalOpen(false);
  };

  const handleFileAndGenerate = (e) => {
    const file = e?.target?.files?.[0];
    if (file) {
        const reader = new FileReader();
        reader.onloadend = () => {
            const result = typeof reader.result === 'string' ? reader.result : null;
            generateFinalPDF(result);
        };
        reader.readAsDataURL(file);
    }
  };

  const generateFinalPDF = async (receiptImg = null) => {
    if (!report || !selectedCollab) return;
    const cData = report?.collabs?.[selectedCollab] ?? null;
    if (!cData) return;

    const collabDisplayName = cData?.name || 'Desconhecido';

    const advanceDetails = Array.isArray(cData?.advanceDetails) ? cData.advanceDetails : [];

    // Calculate Values
    const share = cData.total * SALON_WITHHOLDING_RATE;
    const vales = cData.advances;
    const adjustment = parseFloat(reciboOptions.adjustment) || 0;
    const finalPay = cData.total - share - vales + adjustment;

    // Cash Flow Entry
    if (reciboOptions.addToCashFlow) {
        try {
             const supabase = getSupabaseClient();
             if (!supabase) throw new Error('Supabase não configurado.');
             const id = createId();
               const payload = {
                 id,
                 date: new Date().toISOString().split('T')[0],
                 desc: `Pagamento Fechamento - ${collabDisplayName}`,
                 category: 'pessoal',
                 type: 'out',
                 value: finalPay,
                 created_at: new Date().toISOString(),
               };
             const { error } = await supabase.from('expenses').insert(payload);
             if (error) throw error;
             toast.success("Lançado no Fluxo de Caixa!");
        } catch (error) {
            console.error("Error adding to cash flow:", error);
            toast.error("Erro ao lançar no caixa.");
        }
    }

    const doc = new jsPDF();
    doc.setFontSize(18);
    // Add Logo if available
    // Note: In client-side jsPDF, adding image requires Base64. 
    // Since logo.png is static, we'd need to fetch and convert it, which is complex here.
    // For now, text only.
    doc.text("Espaço Fran Kokott", 10, 20);
    doc.setFontSize(12);
    doc.text(`Recibo de Pagamento - ${collabDisplayName}`, 10, 30);
    doc.text(`Período: ${formatDateBR(report?.start)} a ${formatDateBR(report?.end)}`, 10, 36);
    doc.line(10, 40, 200, 40);

    let y = 50;
    doc.setFontSize(11);
    doc.text(`Total Bruto de Serviços:`, 10, y);
    doc.text(`R$ ${cData.total.toFixed(2)}`, 150, y, { align: 'right' });
    y += 8;

    doc.text(`Retenção Salão (30%):`, 10, y);
    doc.setTextColor(200, 0, 0);
    doc.text(`- R$ ${(cData.total * SALON_WITHHOLDING_RATE).toFixed(2)}`, 150, y, { align: 'right' });
    doc.setTextColor(0, 0, 0);
    y += 8;

    if (cData.advances > 0) {
        doc.text(`Adiantamentos/Vales:`, 10, y);
        doc.setTextColor(200, 0, 0);
        doc.text(`- R$ ${cData.advances.toFixed(2)}`, 150, y, { align: 'right' });
        doc.setTextColor(0, 0, 0);
        y += 8;
    }

    if (adjustment !== 0) {
        doc.text(`Ajuste Manual${reciboOptions.reason ? ` (${reciboOptions.reason})` : ''}:`, 10, y);
        if (adjustment < 0) doc.setTextColor(200, 0, 0);
        else doc.setTextColor(0, 100, 0);
        doc.text(`${adjustment < 0 ? '-' : '+'} R$ ${Math.abs(adjustment).toFixed(2)}`, 150, y, { align: 'right' });
        doc.setTextColor(0, 0, 0);
        y += 8;
    }

    doc.line(10, y, 160, y);
    y += 8;

    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text(`Líquido a Receber:`, 10, y);
    doc.text(`R$ ${finalPay.toFixed(2)}`, 150, y, { align: 'right' });

    y += 14;

    if (advanceDetails.length > 0) {
        doc.setFontSize(12);
        doc.setFont(undefined, 'bold');
        doc.text('Detalhamento de Adiantamentos / Sinais', 10, y);
        y += 6;

        doc.setFontSize(9);
        doc.setFont(undefined, 'normal');
        doc.text('Data', 10, y);
        doc.text('Cliente', 30, y);
        doc.text('Descrição', 80, y);
        doc.text('Valor', 150, y, { align: 'right' });
        y += 5;

        const lineHeight = 4.5;

        advanceDetails.forEach(det => {
            const dateStr = formatDateBR(det?.date, '');
            const client = det.clientName || '';
            const obsText = det.obs || '';
            const valueStr = `R$ ${det.value.toFixed(2)}`;

            const descriptionLines = doc.splitTextToSize(obsText, 60);
            const blockHeight = Math.max(1, descriptionLines.length) * lineHeight;

            if (y + blockHeight > 280) {
                doc.addPage();
                y = 20;
            }

            doc.text(dateStr, 10, y);
            doc.text(client, 30, y);
            doc.text(descriptionLines, 80, y);
            doc.text(valueStr, 150, y, { align: 'right' });

            y += blockHeight + 1.5;
        });

        y += 8;
    }

    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text("Detalhamento dos Serviços:", 10, y);
    y += 6;

    cData.items.forEach(item => {
        if (y > 280) { doc.addPage(); y = 20; }
        doc.text(`${item.c} - ${item.s}`, 10, y);
        doc.text(`R$ ${item.v.toFixed(2)} (${item.m})`, 150, y, { align: 'right' });
        y += 6;
    });

    if (receiptImg) {
        doc.addPage();
        doc.setFontSize(14);
        doc.setFont(undefined, 'bold');
        doc.text("Comprovante Pix Anexado", 10, 20);
        
        try {
            const pdfWidth = doc.internal.pageSize.getWidth();
            const pdfHeight = doc.internal.pageSize.getHeight();
            const margin = 10;
            const maxWidth = pdfWidth - (margin * 2);
            const maxHeight = pdfHeight - 40;

            const imgProps = doc.getImageProperties(receiptImg);
            const ratio = imgProps.width / imgProps.height;
            
            let w = maxWidth;
            let h = w / ratio;
            
            if (h > maxHeight) {
                h = maxHeight;
                w = h * ratio;
            }
            
            doc.addImage(receiptImg, 'JPEG', margin, 30, w, h);
        } catch (e) {
            console.error("Error adding image to PDF", e);
            doc.text("Erro ao anexar imagem do comprovante.", 10, 40);
        }
    }

    doc.save(`recibo_${collabDisplayName}_${formatDateBRForFilename(report?.end)}.pdf`);
    setModalOpen(false);
  };

  const saveToCloud = async () => {
    if (!user) return toast.error('Faça login.');
    if (!isAdmin) return toast.error('Apenas administradores podem salvar.');
    if (!report) return toast.error('Nada processado');
    setSaving(true);
    try {
        const supabase = getSupabaseClient();
        if (!supabase) throw new Error('Supabase não configurado.');

        const startISO = parseDateBRToISO(report?.start) || report?.start || '';
        const endISO = parseDateBRToISO(report?.end) || report?.end || '';
        if (!startISO || !endISO) return toast.error('Período inválido');

        const id = `${endISO}_sem`;
        const name = `Fechamento_${formatDateBR(startISO)}_a_${formatDateBR(endISO)}`;
        const normalized = normalizeLoadedReport(report);
        const { paidToStaff, paid_to_staff, ...rest } = normalized && typeof normalized === 'object' ? normalized : {};
        const paidToStaffValue = Number.isFinite(Number(paidToStaff))
          ? Number(paidToStaff)
          : Number.isFinite(Number(paid_to_staff))
            ? Number(paid_to_staff)
            : 0;
        const payload = {
          id,
          name,
          ...rest,
          start: startISO,
          end: endISO,
          paid_to_staff: paidToStaffValue,
        };
        const { error } = await supabase.from('fechamentos_semanais').upsert(payload);
        if (error) throw error;
        toast.success("Fechamento salvo na nuvem com sucesso!");
    } catch (error) {
        const info = getErrorInfo(error);
        console.error("Error saving closing:", info);
        toast.error(info?.message ? `Erro ao salvar: ${info.message}` : 'Erro ao salvar');
    } finally {
        setSaving(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setCloudItems([]);
      setCloudLoading(false);
      return () => {};
    }

    let cancelled = false;
    const load = async () => {
      setCloudLoading(true);
      try {
        const { data, error } = await supabase
          .from('fechamentos_semanais')
          .select('*')
          .order('end', { ascending: false });
        if (error) throw error;
        if (!cancelled) setCloudItems(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setCloudItems([]);
      } finally {
        if (!cancelled) setCloudLoading(false);
      }
    };

    load();

    const channel = supabase
      .channel('fechamentos-semanais-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fechamentos_semanais' }, () => load())
      .subscribe();

    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  }, [user]);

  const [monthlyItems, setMonthlyItems] = useState([]);
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  useEffect(() => {
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setMonthlyItems([]);
      setMonthlyLoading(false);
      return () => {};
    }

    let cancelled = false;
    const load = async () => {
      setMonthlyLoading(true);
      try {
        const { data, error } = await supabase
          .from('fechamentos_mensais')
          .select('*')
          .order('end', { ascending: false });
        if (error) throw error;
        if (!cancelled) setMonthlyItems(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setMonthlyItems([]);
      } finally {
        if (!cancelled) setMonthlyLoading(false);
      }
    };

    load();

    const channel = supabase
      .channel('fechamentos-mensais-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fechamentos_mensais' }, () => load())
      .subscribe();

    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  }, [user]);

  const filteredCloudItems = cloudItems.filter((it) => {
    const q = cloudSearch.trim().toLowerCase();
    if (!q) return true;
    const name = (it.name || '').toLowerCase();
    const range = `${it.start || ''}_${it.end || ''}`.toLowerCase();
    return name.includes(q) || range.includes(q);
  });

  const loadFromCloud = (item) => {
    if (!item) return;
    const r = { ...item };
    delete r.id;
    delete r.updated_at;
    delete r.name;
    setReport(normalizeLoadedReport(r));
    toast.success('Fechamento carregado da nuvem!');
  };

  const deleteFromCloud = async (table, id) => {
    const confirmWord = prompt('Digite EXCLUIR para confirmar');
    if (confirmWord !== 'EXCLUIR') return;
    try {
      const supabase = getSupabaseClient();
      if (!supabase) throw new Error('Supabase não configurado.');
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) throw error;
      toast.success('Item excluído da nuvem.');
    } catch (e) {
      toast.error('Erro ao excluir da nuvem');
    }
  };

  const handleDownload = () => {
    if (!report) return toast.error('Nada para baixar');
    const payload = downloadIncludeMeta ? { ...report } : (() => {
      const { start, end, gross, fees, net, collabs, products, paidToStaff } = report;
      return { start, end, gross, fees, net, collabs, products, paidToStaff };
    })();
    const json = downloadCompact ? JSON.stringify(payload) : JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Fechamento_${formatDateBRForFilename(report?.start)}_a_${formatDateBRForFilename(report?.end)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloadModalOpen(false);
  };

  const handleUploadFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(reader.result);
        setJsonPreview(obj);
        toast.success('Arquivo carregado, pronto para validar.');
      } catch (e) {
        toast.error('JSON inválido');
      }
    };
    reader.readAsText(file);
  };

  const validateJsonPreview = () => {
    if (!jsonPreview) return toast.error('Nenhum JSON carregado');
    const ok = ['start','end','gross','fees','net','collabs'].every(k => k in jsonPreview);
    if (ok) toast.success('JSON válido');
    else toast.error('Schema incompleto');
  };

  const importJsonPreview = () => {
    if (!jsonPreview) return;
    setReport(normalizeLoadedReport(jsonPreview));
    setUploadModalOpen(false);
    toast.success('Fechamento importado do arquivo.');
  };

  // Edit Handlers
  const openEditList = (collabKey) => {
    const collab = report?.collabs?.[collabKey] ?? null;
    if (!collab) return;
    setSelectedCollab(collabKey);
    setCollabFichas(Array.isArray(collab?.fichas) ? collab.fichas : []);
    setEditListModalOpen(true);
  };

  const handleDeleteFicha = async (id) => {
      if (!confirm("Tem certeza que deseja excluir esta ficha?")) return;
      try {
          const supabase = getSupabaseClient();
          if (!supabase) return toast.error('Supabase não configurado.');
          const { error } = await supabase.from('fichas').delete().eq('id', id);
          if (error) throw error;
          toast.success("Ficha excluída.");
          
          // Update local state to reflect change immediately in modal
          setCollabFichas(prev => prev.filter(f => f.id !== id));
          
          // Refresh main report
          processReport(); 
      } catch (error) {
          console.error("Error deleting ficha:", error);
          toast.error("Erro ao excluir ficha.");
      }
  };

  const handleUpdateFicha = async (updatedFicha) => {
      try {
          const supabase = getSupabaseClient();
          if (!supabase) return toast.error('Supabase não configurado.');
          const id = updatedFicha?.id;
          if (!id) return toast.error('Ficha inválida.');
          const payload = {
            client_name: updatedFicha?.clientName || null,
            professional_name: updatedFicha?.professionalName || null,
            date: updatedFicha?.date || null,
            time: updatedFicha?.time || '12:00',
            obs: updatedFicha?.obs || null,
            items: Array.isArray(updatedFicha?.items) ? updatedFicha.items : [],
            total: Number(updatedFicha?.total) || 0,
          };
          const sanitizedPayload = { ...payload };
          try {
            delete sanitizedPayload.updated_at;
            delete sanitizedPayload.updatedAt;
          } catch {}
          const { error } = await supabase.from('fichas').update(sanitizedPayload).eq('id', id);
          if (error) throw error;
          toast.success("Ficha atualizada!");
          setEditingFicha(null);
          
          // Refresh list and report
          setCollabFichas(prev => prev.map(f => f.id === id ? updatedFicha : f));
          processReport();
      } catch (error) {
          const message =
            (error && typeof error === 'object' && 'message' in error && error.message) ||
            (typeof error === 'string' ? error : null) ||
            null;
          console.error('Error updating ficha:', error);
          toast.error(message ? `Erro ao atualizar ficha: ${message}` : 'Erro ao atualizar ficha.');
      }
  };

  return (
    <div className="space-y-6">
       <div className="card border-t border-yellow-500/30 p-6 bg-[radial-gradient(900px_320px_at_0%_0%,var(--app-accent-glow),transparent_60%)]">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
             <div>

                <h2 className="text-lg font-bold text-zinc-100 flex items-center">
                  Fechamento Financeiro
                  <span className="ml-2 px-2 py-0.5 rounded text-[10px] bg-red-500/10 text-red-300 border border-red-500/20 uppercase tracking-wider font-bold">Admin</span>
                </h2>
                <p className="text-sm text-zinc-300 mt-1">Busca dados de TODOS os usuários.</p>
             </div>
          </div>
          
          <div className="card-muted p-4 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                   <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">Início</label>
                   <input 
                     type="text" 
                     className="input-field" 
                     placeholder="DD-MM-AAAA"
                     inputMode="numeric"
                     value={dateInputs?.start || ''}
                     onChange={(e) => {
                      const masked = maskDateInput(e.target.value);
                      setDateInputs((prev) => ({ ...(prev || {}), start: masked }));
                      if (!masked) {
                        setDates((prev) => ({ ...(prev || {}), start: '' }));
                        return;
                      }
                      const iso = parseDateBRToISO(masked);
                      if (iso) setDates((prev) => ({ ...(prev || {}), start: iso }));
                     }}
                    />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">Fim</label>
                   <input 
                     type="text" 
                     className="input-field" 
                     placeholder="DD-MM-AAAA"
                     inputMode="numeric"
                     value={dateInputs?.end || ''}
                     onChange={(e) => {
                      const masked = maskDateInput(e.target.value);
                      setDateInputs((prev) => ({ ...(prev || {}), end: masked }));
                      if (!masked) {
                        setDates((prev) => ({ ...(prev || {}), end: '' }));
                        return;
                      }
                      const iso = parseDateBRToISO(masked);
                      if (iso) setDates((prev) => ({ ...(prev || {}), end: iso }));
                     }}
                    />
                </div>
                <div className="flex flex-wrap items-stretch gap-2 col-span-1 md:col-span-2 lg:col-span-4 overflow-x-auto p-1">
                  <button 
                    onClick={processReport}
                    disabled={loading}
                    className="btn btn-secondary whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm"
                  >
                     {loading ? 'Processando...' : 'Processar'}
                  </button>
                  <button
                    onClick={openPaymentsModal}
                    className="btn btn-secondary whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center gap-2"
                  >
                    <FileText className="w-4 h-4" /> Pagamentos
                  </button>

                  <button
                    type="button"
                    onClick={() => setActionsModal({ open: true, type: 'export' })}
                    className="btn btn-secondary whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center gap-2"
                  >
                    <FileDown className="w-4 h-4" /> Exportar
                  </button>

                  <button
                    type="button"
                    onClick={() => setActionsModal({ open: true, type: 'save' })}
                    className="btn btn-secondary whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm flex items-center justify-center gap-2"
                  >
                    <Cloud className="w-4 h-4" /> Salvar
                  </button>

                  <button
                     onClick={() => setUploadModalOpen(true)}
                     className="btn btn-secondary whitespace-nowrap px-3 h-[46px] shadow-sm text-xs sm:text-sm"
                  >
                    Carregar JSON
                  </button>
                </div>
            </div>
          </div>
      </div>

       {!report && !loading && (
           <div className="text-center py-16">
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-4">
                 <Download className="w-10 h-10 text-zinc-500" />
              </div>
              <h3 className="text-lg font-medium text-zinc-100">Nenhum dado processado</h3>
              <p className="text-zinc-400 mt-1">Selecione as datas para buscar fichas de toda a equipe.</p>
           </div>
       )}

      {report && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
            {adminModeNotice && (
              <div className="card p-4 border border-yellow-500/30 bg-yellow-500/10">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm text-yellow-200">{adminModeNotice}</div>
                  <button
                    type="button"
                    onClick={() => setAdminModeNotice(null)}
                    className="text-yellow-200/80 hover:text-yellow-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="card p-4">
                    <span className="text-xs text-zinc-300 uppercase font-bold">Faturamento Bruto</span>
                    <div className="text-2xl font-bold text-yellow-500 mt-1">R$ {Number(report?.gross ?? 0).toFixed(2)}</div>
                </div>
                <div className="card p-4">
                    <span className="text-xs text-zinc-300 uppercase font-bold">Taxas Cartão (Estimado)</span>
                    <div className="text-2xl font-bold text-red-400 mt-1">- R$ {Number(report?.fees ?? 0).toFixed(2)}</div>
                </div>
                <div className="card p-4">
                    <span className="text-xs text-zinc-300 uppercase font-bold">Líquido Salão</span>
                  <div className="text-2xl font-bold text-emerald-300 mt-1">R$ {Number(report?.net ?? 0).toFixed(2)}</div>
                    <p className="text-xs text-zinc-400 mt-1">Após pgto profissionais e taxas</p>
                </div>
            </div>

            {/* Collaborators List */}
            <div className="grid grid-cols-1 gap-6">
                {Object.values(report?.collabs ?? {}).map(c => {
                    const share = c.total * SALON_WITHHOLDING_RATE;
                    const pay = c.total - share - c.advances;
                    
                    return (
                        <div key={c.key || c.name} className="card p-6 relative">
                            <div className="flex justify-between items-start mb-4 border-b border-zinc-800 pb-4">
                                <div>
                                    <h4 className="font-bold text-lg text-zinc-100">{c.name}</h4>
                                    <span className="text-xs bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 px-2 py-0.5 rounded">{c.items.length} serviços</span>
                                </div>
                                <div className="text-right">
                                    <span className="text-xs font-semibold text-zinc-300 uppercase">A Pagar</span>
                                    <div className="font-bold text-2xl text-emerald-300">R$ {pay.toFixed(2)}</div>
                                </div>
                            </div>
                            
                            <div className="card-muted grid grid-cols-2 gap-4 text-sm mb-4 p-3">
                                <div><span className="text-xs text-zinc-300 uppercase block">Bruto</span><span className="font-bold text-zinc-100">R$ {c.total.toFixed(2)}</span></div>
                                <div><span className="text-xs text-zinc-300 uppercase block">Retenção (30%)</span><span className="font-bold text-red-400">- R$ {share.toFixed(2)}</span></div>
                            </div>

                            {c.advances > 0 && (
                                <div className="text-red-300 font-bold text-sm mb-2">
                                    (-) Adiantamentos/Sinais: R$ {c.advances.toFixed(2)}
                                </div>
                            )}

                            {c.obsList.length > 0 && (
                                <div className="mt-3 bg-yellow-500/10 p-2 rounded text-[10px] text-yellow-200 border border-yellow-500/20 mb-4">
                                    <strong>Obs Fichas:</strong>
                                    <ul className="list-disc pl-3 mt-1">
                                        {c.obsList.map((obs, i) => <li key={i}>{obs}</li>)}
                                    </ul>
                                </div>
                            )}

                            <div className="flex justify-between items-center mt-4 pt-4 border-t border-zinc-800">
                                <details className="group">
                                    <summary className="text-xs font-bold text-yellow-500 cursor-pointer list-none flex items-center gap-1">
                                        Ver Detalhes
                                    </summary>
                                    <ul className="card-muted mt-2 text-xs text-zinc-300 space-y-1 max-h-40 overflow-y-auto p-2">
                                        {c.items.map((i, idx) => (
                                            <li key={idx} className="flex justify-between">
                                                <span>{i.c} - {i.s}</span>
                                                <span className="font-mono">R$ {i.v.toFixed(0)} ({i.m})</span>
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                                <button 
                                        onClick={() => openEditList(c.key || normalizeProfessionalKey(c.name))}
                                        className="btn btn-secondary text-xs px-3 py-2 flex items-center gap-2"
                                    >
                                        <Edit className="w-3 h-3" /> Editar
                                    </button>
                                    <button 
                                        onClick={() => openReceiptModal(c.key || normalizeProfessionalKey(c.name))}
                                        className="btn btn-secondary text-xs px-3 py-2 flex items-center gap-2"
                                    >
                                        <FileText className="w-3 h-3" /> PDF Recibo
                                    </button>
                                </div>
                        </div>
                    );
                })}
            </div>
            
            {/* Products List */}
            {report.products.length > 0 && (
                <div className="card p-6">
                    <h3 className="font-bold text-zinc-100 mb-4">Vendas de Produtos</h3>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-zinc-950/40 text-zinc-400 uppercase font-semibold text-xs">
                                <tr>
                                    <th className="p-3">Produto</th>
                                    <th className="p-3">Profissional</th>
                                    <th className="p-3">Cliente</th>
                                    <th className="p-3 text-right">Valor</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-800">
                                {report.products.map((p, i) => (
                                    <tr key={i}>
                                        <td className="p-3 font-medium text-zinc-100">{p.p}</td>
                                        <td className="p-3 text-zinc-400">{p.s}</td>
                                        <td className="p-3 text-zinc-400">{p.c}</td>
                                        <td className="p-3 text-right font-mono text-zinc-100">R$ {p.v.toFixed(2)}</td>
                                    </tr>
                                ))}
                                <tr className="bg-zinc-950/40 font-bold">
                                    <td colSpan="3" className="p-3 text-right text-zinc-300">Total Produtos:</td>
                                    <td className="p-3 text-right text-yellow-500">R$ {report.products.reduce((a,b) => a + b.v, 0).toFixed(2)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <div className="card p-6">
              <div
                className={`flex justify-between items-center ${isCloudCollapsed ? '' : 'mb-4'} cursor-pointer select-none`}
                role="button"
                tabIndex={0}
                aria-expanded={!isCloudCollapsed}
                aria-controls="cloud-section"
                onClick={() => setIsCloudCollapsed((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setIsCloudCollapsed((v) => !v);
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ChevronDown className={`w-4 h-4 text-zinc-300 shrink-0 transition-transform ${isCloudCollapsed ? '' : 'rotate-180'}`} />
                  <h3 className="font-bold text-zinc-100 truncate">Arquivos na Nuvem</h3>
                </div>
                <div className="flex items-center gap-2">
                  {!isCloudCollapsed && (
                    <input
                      type="text"
                      value={cloudSearch}
                      onChange={(e) => setCloudSearch(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="input-field text-sm"
                      placeholder="Pesquisar por nome ou período"
                    />
                  )}
                  <span className="text-xs text-zinc-300">{filteredCloudItems.length} itens</span>
                </div>
              </div>
              {!isCloudCollapsed && (
                <div id="cloud-section">
                  {cloudLoading ? (
                    <div className="p-6 text-center text-zinc-300">Carregando...</div>
                  ) : filteredCloudItems.length === 0 ? (
                    <div className="p-6 text-center text-zinc-300">Nenhum arquivo na nuvem.</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredCloudItems.map((it) => (
                        <div key={it.id} className="card-muted p-4">
                          <div className="flex justify-between items-start mb-2">
                            <div>
                              <div className="font-bold text-zinc-100 text-sm">
                                {(() => {
                                  const s = formatDateBR(it?.start);
                                  const e = formatDateBR(it?.end);
                                  if (it?.name) {
                                    return String(it.name)
                                      .replaceAll(String(it?.start ?? ''), s)
                                      .replaceAll(String(it?.end ?? ''), e);
                                  }
                                  return `Fechamento ${s} a ${e}`;
                                })()}
                              </div>
                              <div className="text-xs text-zinc-300">
                                Atualizado:{' '}
                                {(() => {
                                  const v = it.updated_at || it.updatedAt;
                                  if (!v) return '-';
                                  return formatDateTimeBR(v, '-');
                                })()}
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <button onClick={() => loadFromCloud(it)} className="btn btn-secondary text-xs px-3 py-1">Carregar</button>
                              <button onClick={() => deleteFromCloud('fechamentos_semanais', it.id)} className="btn btn-danger text-xs px-3 py-1">Excluir</button>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div><span className="text-zinc-300">Período</span><div className="font-mono text-zinc-100">{formatDateBR(it?.start)} → {formatDateBR(it?.end)}</div></div>
                            <div><span className="text-zinc-300">Bruto</span><div className="font-mono text-zinc-100">R$ {(it.gross||0).toFixed?.(2) || (it.gross? it.gross : 0)}</div></div>
                            <div><span className="text-zinc-300">Líquido</span><div className="font-mono text-zinc-100">R$ {(it.net||0).toFixed?.(2) || (it.net? it.net : 0)}</div></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="card p-6">
              <div
                className={`flex justify-between items-center ${isMonthlyCollapsed ? '' : 'mb-4'} cursor-pointer select-none`}
                role="button"
                tabIndex={0}
                aria-expanded={!isMonthlyCollapsed}
                aria-controls="monthly-section"
                onClick={() => setIsMonthlyCollapsed((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setIsMonthlyCollapsed((v) => !v);
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ChevronDown className={`w-4 h-4 text-zinc-300 shrink-0 transition-transform ${isMonthlyCollapsed ? '' : 'rotate-180'}`} />
                  <h3 className="font-bold text-zinc-100 truncate">Fechamentos Mensais</h3>
                </div>
                <span className="text-xs text-zinc-300">{monthlyItems.length} itens</span>
              </div>
              {!isMonthlyCollapsed && (
                <div id="monthly-section">
                  {monthlyLoading ? (
                    <div className="p-6 text-center text-zinc-300">Carregando...</div>
                  ) : monthlyItems.length === 0 ? (
                    <div className="p-6 text-center text-zinc-300">Nenhum fechamento mensal salvo.</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {monthlyItems.map((it) => (
                        <div key={it.id} className="card-muted p-4">
                          <div className="flex justify-between items-start mb-2">
                            <div>
                              <div className="font-bold text-zinc-100 text-sm">
                                {(() => {
                                  const s = formatDateBR(it?.start);
                                  const e = formatDateBR(it?.end);
                                  if (it?.name) {
                                    return String(it.name)
                                      .replaceAll(String(it?.start ?? ''), s)
                                      .replaceAll(String(it?.end ?? ''), e);
                                  }
                                  return `Mensal ${s} a ${e}`;
                                })()}
                              </div>
                              <div className="text-xs text-zinc-300">
                                Atualizado:{' '}
                                {(() => {
                                  const v = it.updated_at || it.updatedAt;
                                  if (!v) return '-';
                                  return formatDateTimeBR(v, '-');
                                })()}
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <button onClick={() => loadFromCloud(it)} className="btn btn-secondary text-xs px-3 py-1">Carregar</button>
                              <button onClick={() => deleteFromCloud('fechamentos_mensais', it.id)} className="btn btn-danger text-xs px-3 py-1">Excluir</button>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div><span className="text-zinc-300">Período</span><div className="font-mono text-zinc-100">{formatDateBR(it?.start)} → {formatDateBR(it?.end)}</div></div>
                            <div><span className="text-zinc-300">Bruto</span><div className="font-mono text-zinc-100">R$ {(it.gross||0).toFixed?.(2) || (it.gross? it.gross : 0)}</div></div>
                            <div><span className="text-zinc-300">Líquido</span><div className="font-mono text-zinc-100">R$ {(it.net||0).toFixed?.(2) || (it.net? it.net : 0)}</div></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
        </div>
      )}
      
      {/* Modal Receipt */}
      {modalOpen && selectedCollab && report?.collabs?.[selectedCollab] && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="card w-full max-w-md p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-bold text-zinc-100">Gerar PDF Individual</h3>
                      <button onClick={() => setModalOpen(false)} className="text-zinc-400 hover:text-zinc-200">
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  
                  {(() => {
                      const cData = report?.collabs?.[selectedCollab] ?? null;
                      if (!cData) return null;
                      const share = cData.total * SALON_WITHHOLDING_RATE;
                      const vales = cData.advances;
                      const adj = parseFloat(reciboOptions.adjustment) || 0;
                      const finalPay = cData.total - share - vales + adj;

                      return (
                          <div className="space-y-4">
                              <div className="bg-yellow-500/10 p-4 rounded-xl border border-yellow-500/20">
                                  <h4 className="font-bold text-yellow-200 mb-2 text-sm">Confirme os valores antes de gerar:</h4>
                                  <div className="space-y-1 text-sm">
                                      <div className="flex justify-between">
                                          <span className="text-yellow-200">Total Serviços:</span>
                                          <span className="font-bold text-zinc-100">R$ {cData.total.toFixed(2)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                          <span className="text-yellow-200">Retenção (30%):</span>
                                          <span className="font-bold text-red-300">- R$ {share.toFixed(2)}</span>
                                      </div>
                                      <div className="flex justify-between">
                                          <span className="text-yellow-200">Sinais/Vales:</span>
                                          <span className="font-bold text-red-300">- R$ {vales.toFixed(2)}</span>
                                      </div>
                                      <div className="border-t border-yellow-500/20 pt-2 mt-2 flex justify-between items-center">
                                          <span className="text-yellow-200 font-bold text-lg">A Pagar:</span>
                                          <span className="font-bold text-emerald-300 text-xl">R$ {finalPay.toFixed(2)}</span>
                                      </div>
                                  </div>
                              </div>

                              <div>
                                  <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Ajuste Manual (Opcional)</label>
                                  <div className="flex gap-2 mb-2">
                                      <input 
                                          type="number" 
                                          step="0.01"
                                          className="input-field" 
                                          placeholder="Ex: -50.00 ou 20.00"
                                          value={reciboOptions.adjustment}
                                          onChange={e => setReciboOptions({...reciboOptions, adjustment: e.target.value})}
                                      />
                                      <button className="btn btn-secondary px-4 text-sm font-bold opacity-50 cursor-not-allowed">Aplicar</button>
                                  </div>
                                  <input 
                                      type="text" 
                                      className="input-field" 
                                      placeholder="Motivo do ajuste (Ex: Vale transporte)"
                                      value={reciboOptions.reason}
                                      onChange={e => setReciboOptions({...reciboOptions, reason: e.target.value})}
                                  />
                                  <p className="text-[10px] text-zinc-500 mt-1">Use valores negativos (-) para descontos extras.</p>
                              </div>

                              <div className="card-muted p-3 flex items-center gap-3">
                                  <input 
                                      type="checkbox" 
                                      id="cashflow"
                                      className="w-5 h-5 rounded border-zinc-700 bg-zinc-950/40 text-yellow-500 focus:ring-yellow-500/30"
                                      checked={reciboOptions.addToCashFlow}
                                      onChange={e => setReciboOptions({...reciboOptions, addToCashFlow: e.target.checked})}
                                  />
                                  <label htmlFor="cashflow" className="text-sm font-medium text-zinc-200 cursor-pointer select-none">
                                      Lançar saída no Fluxo de Caixa
                                  </label>
                              </div>

                              <div>
                                  <p className="text-sm font-medium text-zinc-200 mb-3">
                                      Deseja anexar o comprovante de pagamento ao PDF da <span className="font-bold">{cData?.name || 'Desconhecido'}</span>?
                                  </p>
                                  
                                  <div className="space-y-3">
                                      <label className="btn btn-primary w-full py-3 flex items-center justify-center gap-2 cursor-pointer">
                                          <Upload className="w-5 h-5" />
                                          Sim, anexar (Abrir Arquivos)
                                          <input 
                                              type="file" 
                                              accept="image/*" 
                                              onChange={handleFileAndGenerate}
                                              className="hidden"
                                          />
                                      </label>
                                      
                                      <button 
                                          onClick={() => generateFinalPDF(null)}
                                          className="btn btn-secondary w-full py-3 font-semibold"
                                      >
                                          Não, gerar sem comprovante
                                      </button>
                                      
                                      <button 
                                          onClick={() => setModalOpen(false)}
                                          className="btn btn-ghost w-full py-2 font-medium"
                                      >
                                          Cancelar
                                      </button>
                                  </div>
                              </div>
                          </div>
                      );
                  })()}
              </div>
          </div>
      )}

      {paymentsModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div
            className={`card w-full ${paymentMode === 'advance' ? 'max-w-2xl' : 'max-w-md'} p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto`}
          >
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold text-zinc-100">Pagamentos</h3>
              <button onClick={() => setPaymentsModalOpen(false)} className="text-zinc-400 hover:text-zinc-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Tipo</label>
                <select
                  className="input-field"
                  value={paymentMode || 'daily'}
                  onChange={(e) => {
                    const nextMode = String(e.target.value || 'daily');
                    const today = new Date().toISOString().split('T')[0];

                    if (nextMode === 'advance') {
                      if (!report) {
                        toast.error('Processe o período primeiro.');
                        return;
                      }
                      if (!dates?.start || !dates?.end) {
                        toast.error('Selecione as datas do fechamento.');
                        return;
                      }
                      setAdvanceSingle({
                        paymentDate: today,
                        collabName: '',
                        value: '',
                        description: '',
                        addToCashFlow: true,
                        deductInClosing: true,
                      });
                      setPaymentMode('advance');
                      setPaymentDateInput(formatDateBR(today, ''));
                      return;
                    }

                    setPaymentMode(nextMode);
                    setPaymentDateInput(formatDateBR(String(auxPayment?.paymentDate || today), ''));
                    setAuxPayment((prev) => {
                      const next = { ...(prev || {}), kind: nextMode };
                      if (!next?.paymentDate) next.paymentDate = today;

                      if (nextMode === 'manager') {
                        next.name = String(next?.name || '').trim() ? next.name : 'Gestor';
                        next.periodStart = next?.periodStart || dates?.start || today;
                        next.periodEnd = next?.periodEnd || dates?.end || today;
                      }

                      return next;
                    });
                  }}
                >
                  <option value="daily">Diária (Freelancer/Estagiária)</option>
                  <option value="manager">Comissão do Gestor (% do Bruto)</option>
                  <option value="advance">Vale (Individual)</option>
                </select>
              </div>

              {paymentMode === 'advance' ? (
                <>
                  <datalist id="collabs-advances-list">
                    {Object.values(report?.collabs ?? {})
                      .sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || '')))
                      .map((c) => (
                        <option key={c?.key || c?.name} value={c?.name || ''} />
                      ))}
                  </datalist>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Data do pagamento</label>
                      <input
                        type="text"
                        className="input-field"
                        placeholder="DD-MM-AAAA"
                        inputMode="numeric"
                        value={paymentDateInput || ''}
                        onChange={(e) => {
                          const masked = maskDateInput(e.target.value);
                          setPaymentDateInput(masked);
                          if (!masked) {
                            setAdvanceSingle((prev) => ({ ...(prev || {}), paymentDate: '' }));
                            return;
                          }
                          const iso = parseDateBRToISO(masked);
                          if (iso) setAdvanceSingle((prev) => ({ ...(prev || {}), paymentDate: iso }));
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Valor</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="input-field"
                        value={advanceSingle?.value || ''}
                        onChange={(e) => setAdvanceSingle((prev) => ({ ...(prev || {}), value: e.target.value }))}
                        placeholder="Ex: 50.00"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Colaborador</label>
                    <input
                      type="text"
                      className="input-field"
                      list="collabs-advances-list"
                      value={advanceSingle?.collabName || ''}
                      onChange={(e) => setAdvanceSingle((prev) => ({ ...(prev || {}), collabName: e.target.value }))}
                      placeholder="Digite o nome..."
                    />
                  </div>

                  <div className="card-muted p-4">
                    <div className="flex justify-between items-center mb-3">
                      <span className="text-sm font-semibold text-zinc-200">Período</span>
                      <span className="text-xs text-zinc-400">
                        Período: {formatDateBR(dates?.start, '')} a {formatDateBR(dates?.end, '')}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Observação (Opcional)</label>
                    <input
                      type="text"
                      className="input-field"
                      value={advanceSingle?.description || ''}
                      onChange={(e) => setAdvanceSingle((prev) => ({ ...(prev || {}), description: e.target.value }))}
                      placeholder="Ex: Vale da semana"
                    />
                  </div>

                  <div className="card-muted p-3 flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="adv_cashflow"
                      className="w-5 h-5 rounded border-zinc-700 bg-zinc-950/40 text-yellow-500 focus:ring-yellow-500/30"
                      checked={!!advanceSingle?.addToCashFlow}
                      onChange={(e) => setAdvanceSingle((prev) => ({ ...(prev || {}), addToCashFlow: e.target.checked }))}
                    />
                    <label htmlFor="adv_cashflow" className="text-sm font-medium text-zinc-200 cursor-pointer select-none">
                      Lançar saída no Fluxo de Caixa
                    </label>
                  </div>

                  <div className="card-muted p-3 flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="adv_deduct"
                      className="w-5 h-5 rounded border-zinc-700 bg-zinc-950/40 text-yellow-500 focus:ring-yellow-500/30"
                      checked={!!advanceSingle?.deductInClosing}
                      onChange={(e) => setAdvanceSingle((prev) => ({ ...(prev || {}), deductInClosing: e.target.checked }))}
                    />
                    <label htmlFor="adv_deduct" className="text-sm font-medium text-zinc-200 cursor-pointer select-none">
                      Descontar no fechamento deste período
                    </label>
                  </div>

                  <div className="flex gap-2">
                    <button onClick={confirmAdvanceSingle} className="btn btn-primary flex-1 py-3 font-semibold">
                      Confirmar vale
                    </button>
                    <button onClick={() => setPaymentsModalOpen(false)} className="btn btn-secondary px-4">
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Nome</label>
                    <input
                      type="text"
                      className="input-field"
                      value={auxPayment?.name || ''}
                      onChange={(e) => setAuxPayment((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder={auxPayment?.kind === 'manager' ? 'Ex: Gestor' : 'Ex: Maria'}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Data do pagamento</label>
                      <input
                        type="text"
                        className="input-field"
                        placeholder="DD-MM-AAAA"
                        inputMode="numeric"
                        value={paymentDateInput || ''}
                        onChange={(e) => {
                          const masked = maskDateInput(e.target.value);
                          setPaymentDateInput(masked);
                          if (!masked) {
                            setAuxPayment((prev) => ({ ...prev, paymentDate: '' }));
                            return;
                          }
                          const iso = parseDateBRToISO(masked);
                          if (iso) setAuxPayment((prev) => ({ ...prev, paymentDate: iso }));
                        }}
                      />
                    </div>
                    {auxPayment?.kind === 'daily' ? (
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Dias</label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          className="input-field"
                          value={auxPayment?.days ?? 1}
                          onChange={(e) => setAuxPayment((prev) => ({ ...prev, days: e.target.value }))}
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">% do bruto</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="input-field"
                          value={auxPayment?.percent || ''}
                          onChange={(e) => setAuxPayment((prev) => ({ ...prev, percent: e.target.value }))}
                          placeholder="Ex: 10"
                        />
                      </div>
                    )}
                  </div>

                  {auxPayment?.kind === 'daily' ? (
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Valor da diária</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="input-field"
                        value={auxPayment?.dailyRate || ''}
                        onChange={(e) => setAuxPayment((prev) => ({ ...prev, dailyRate: e.target.value }))}
                        placeholder="Ex: 120.00"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Início</label>
                        <input
                          type="date"
                          className="input-field"
                          value={auxPayment?.periodStart || ''}
                          onChange={(e) => setAuxPayment((prev) => ({ ...prev, periodStart: e.target.value, grossBase: 0 }))}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Fim</label>
                        <input
                          type="date"
                          className="input-field"
                          value={auxPayment?.periodEnd || ''}
                          onChange={(e) => setAuxPayment((prev) => ({ ...prev, periodEnd: e.target.value, grossBase: 0 }))}
                        />
                      </div>
                    </div>
                  )}

                  <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-100">
                    <h4 className="font-bold text-yellow-800 mb-2 text-sm">Resumo</h4>
                    {(() => {
                      const kind = String(auxPayment?.kind || 'daily');
                      const dailyRate = parseFloat(String(auxPayment?.dailyRate ?? '').replace(',', '.'));
                      const days = parseInt(String(auxPayment?.days ?? 1), 10);
                      const percent = parseFloat(String(auxPayment?.percent ?? '').replace(',', '.'));
                      const periodStart = String(auxPayment?.periodStart || '').trim();
                      const periodEnd = String(auxPayment?.periodEnd || '').trim();
                      const reportGross =
                        report &&
                        report?.start === periodStart &&
                        report?.end === periodEnd &&
                        Number.isFinite(Number(report?.gross))
                          ? Number(report.gross)
                          : null;
                      const grossBase = Number.isFinite(Number(reportGross))
                        ? Number(reportGross)
                        : Number.isFinite(Number(auxPayment?.grossBase))
                          ? Number(auxPayment.grossBase)
                          : 0;
                      const total =
                        kind === 'manager'
                          ? (Number.isFinite(percent) && percent > 0 && grossBase > 0 ? (grossBase * percent) / 100 : 0)
                          : (Number.isFinite(dailyRate) && dailyRate > 0 && Number.isFinite(days) && days > 0 ? dailyRate * days : 0);
                      return (
                        <div className="space-y-1 text-sm">
                          {kind === 'manager' ? (
                            <>
                              <div className="flex justify-between">
                                <span className="text-yellow-700">Bruto do período:</span>
                                <span className="font-bold text-yellow-900">R$ {grossBase.toFixed(2)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-yellow-700">%:</span>
                                <span className="font-bold text-yellow-900">{Number.isFinite(percent) ? percent.toFixed(2) : '0.00'}%</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex justify-between">
                                <span className="text-yellow-700">Diária:</span>
                                <span className="font-bold text-yellow-900">R$ {Number.isFinite(dailyRate) ? dailyRate.toFixed(2) : '0.00'}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-yellow-700">Dias:</span>
                                <span className="font-bold text-yellow-900">{Number.isFinite(days) ? days : 0}</span>
                              </div>
                            </>
                          )}
                          <div className="border-t border-yellow-200 pt-2 mt-2 flex justify-between items-center">
                            <span className="text-yellow-800 font-bold text-lg">Total:</span>
                            <span className="font-bold text-green-700 text-xl">R$ {total.toFixed(2)}</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Observação (Opcional)</label>
                    <input
                      type="text"
                      className="input-field"
                      value={auxPayment?.description || ''}
                      onChange={(e) => setAuxPayment((prev) => ({ ...prev, description: e.target.value }))}
                      placeholder="Ex: Diárias semana 1"
                    />
                  </div>

                  <div className="bg-gray-50 p-3 rounded-lg border border-gray-100 flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="aux_cashflow"
                      className="w-5 h-5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      checked={!!auxPayment?.addToCashFlow}
                      onChange={(e) => setAuxPayment((prev) => ({ ...prev, addToCashFlow: e.target.checked }))}
                    />
                    <label htmlFor="aux_cashflow" className="text-sm font-medium text-gray-700 cursor-pointer select-none">
                      Lançar saída no Fluxo de Caixa
                    </label>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-3">Deseja anexar o comprovante Pix ao PDF?</p>
                    <div className="space-y-3">
                      <label className="btn w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-lg shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95">
                        <Upload className="w-5 h-5" />
                        Sim, anexar (Abrir Arquivos)
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleAuxFileAndGenerate}
                          className="hidden"
                        />
                      </label>

                      <button
                        onClick={() => generateAuxPaymentPDF(null)}
                        className="btn w-full bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-3 rounded-lg border border-gray-200 transition-colors"
                      >
                        Não, gerar sem comprovante
                      </button>

                      <button
                        onClick={() => setPaymentsModalOpen(false)}
                        className="btn w-full bg-white text-gray-500 font-medium py-2 rounded-lg border border-gray-200 hover:bg-gray-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {uploadModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Carregar arquivo .json</h3>
              <button onClick={() => setUploadModalOpen(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="border-2 border-dashed rounded-lg p-6 text-center mb-4">
              <input type="file" accept="application/json" onChange={(e) => e.target.files && handleUploadFile(e.target.files[0])} />
            </div>
            <div className="bg-gray-50 rounded p-3 text-xs max-h-40 overflow-auto mb-4">
              {jsonPreview ? <pre>{JSON.stringify(jsonPreview, null, 2)}</pre> : <div className="text-gray-400">Nenhum arquivo selecionado</div>}
            </div>
            <div className="flex gap-2">
              <button onClick={validateJsonPreview} className="btn bg-gray-200 text-gray-800 flex-1">Validar</button>
              <button onClick={importJsonPreview} className="btn bg-indigo-600 text-white flex-1">Importar</button>
            </div>
          </div>
        </div>
      )}

      {actionsModal?.open && (
        <div
          className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeActionsModal();
          }}
        >
          <div className="card w-full max-w-md p-6 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-zinc-100">
                {actionsModal?.type === 'save' ? 'Salvar' : 'Exportar'}
              </h3>
              <button onClick={closeActionsModal} className="text-zinc-400 hover:text-zinc-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!report && (
              <div className="mb-4 bg-yellow-500/10 border border-yellow-500/20 text-yellow-200 rounded-lg p-3 text-sm">
                Processe o período primeiro para habilitar as ações.
              </div>
            )}

            <div className="space-y-2">
              {actionsModal?.type === 'export' ? (
                <>
                  <button
                    type="button"
                    disabled={!report}
                    onClick={() => {
                      closeActionsModal();
                      setDownloadModalOpen(true);
                    }}
                    className="btn btn-secondary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <FileDown className="w-4 h-4" /> Baixar JSON
                  </button>
                  <button
                    type="button"
                    disabled={!report}
                    onClick={() => {
                      closeActionsModal();
                      exportMonthlyCSV();
                    }}
                    className="btn btn-secondary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <FileSpreadsheet className="w-4 h-4" /> Exportar CSV
                  </button>
                  <button
                    type="button"
                    disabled={!report}
                    onClick={() => {
                      closeActionsModal();
                      exportMonthlyPDF();
                    }}
                    className="btn btn-secondary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <FileText className="w-4 h-4" /> Exportar PDF
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!report || saving}
                    onClick={() => {
                      closeActionsModal();
                      saveToCloud();
                    }}
                    className="btn btn-secondary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Cloud className="w-4 h-4" /> {saving ? 'Salvando...' : 'Salvar na Nuvem'}
                  </button>
                  <button
                    type="button"
                    disabled={!report}
                    onClick={saveMonthly}
                    className="btn btn-secondary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Save className="w-4 h-4" /> Salvar Mensal
                  </button>
                  <button
                    type="button"
                    disabled={!report || backupLoading}
                    onClick={() => {
                      closeActionsModal();
                      handleFullBackup();
                    }}
                    className="btn btn-danger w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download className="w-4 h-4" /> {backupLoading ? 'Gerando backup...' : 'Backup Completo'}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={closeActionsModal}
                className="btn btn-ghost w-full"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {downloadModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-800">Baixar .json</h3>
              <button onClick={() => setDownloadModalOpen(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="space-y-2 text-sm mb-4">
              <label className="flex items-center gap-2"><input type="checkbox" checked={downloadIncludeMeta} onChange={(e)=>setDownloadIncludeMeta(e.target.checked)} /> Incluir metadados</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={downloadCompact} onChange={(e)=>setDownloadCompact(e.target.checked)} /> Compactar (sem identação)</label>
            </div>
            <div className="flex gap-2">
              <button onClick={handleDownload} className="btn bg-gray-800 text-white flex-1">Baixar</button>
            </div>
          </div>
        </div>
      )}
      {/* Edit List Modal */}
      {editListModalOpen && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="card w-full max-w-2xl p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-bold text-zinc-100">Editar Fichas - {report?.collabs?.[selectedCollab]?.name || 'Desconhecido'}</h3>
                      <button onClick={() => setEditListModalOpen(false)} className="text-zinc-400 hover:text-zinc-200">
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  
                  <div className="space-y-3">
                      {collabFichas.length === 0 ? (
                          <p className="text-center text-zinc-500 py-8">Nenhuma ficha encontrada neste período.</p>
                      ) : (
                          collabFichas.map(ficha => (
                              <div key={ficha.id} className="card-muted p-4 flex flex-col sm:flex-row justify-between gap-4">
                                  <div>
                                      <div className="flex items-center gap-2 mb-1">
                                          <span className="font-bold text-zinc-100">
                                              {formatDateBR(ficha?.date, 'Data Inválida')}
                                          </span>
                                          <span className="text-xs text-zinc-400 bg-zinc-950/40 border border-zinc-800 px-1.5 py-0.5 rounded">
                                              {ficha.time || '12:00'}
                                          </span>
                                      </div>
                                      <p className="text-sm text-yellow-200 font-medium mb-1">{ficha.clientName}</p>
                                      
                                      {ficha.obs && (
                                          <p className="text-xs text-yellow-200 bg-yellow-500/10 border border-yellow-500/20 px-2 py-1 rounded inline-block mb-2">
                                              Obs: {ficha.obs}
                                          </p>
                                      )}

                                      <div className="space-y-1">
                                          {ficha.items && ficha.items.map((item, idx) => (
                                              <div key={idx} className="text-xs text-zinc-400 flex items-center gap-1">
                                                  <span>{item.type === 'servico' ? '✂️' : '🛍️'}</span>
                                                  <span>{item.name}</span>
                                                  <span className="font-mono text-zinc-500">- R$ {item.value.toFixed(2)}</span>
                                              </div>
                                          ))}
                                      </div>
                                  </div>
                                  
                                  <div className="flex flex-row sm:flex-col items-end justify-between sm:justify-start gap-2 min-w-[120px]">
                                      <span className="font-bold text-lg text-emerald-300">R$ {ficha.total.toFixed(2)}</span>
                                      
                                      <div className="flex gap-2 mt-2">
                                          <button 
                                              onClick={() => setEditingFicha(ficha)}
                                              className="p-2 text-yellow-500 hover:bg-zinc-900/60 rounded transition-colors"
                                              title="Editar Ficha"
                                          >
                                              <Edit className="w-4 h-4" />
                                          </button>
                                          <button 
                                              onClick={() => handleDeleteFicha(ficha.id)}
                                              className="p-2 text-red-400 hover:bg-zinc-900/60 rounded transition-colors"
                                              title="Excluir Ficha"
                                          >
                                              <Trash2 className="w-4 h-4" />
                                          </button>
                                      </div>
                                  </div>
                              </div>
                          ))
                      )}
                  </div>
              </div>
          </div>
      )}

      {/* Edit Single Ficha Form Modal */}
      {editingFicha && (
          <div className="fixed inset-0 bg-black/50 z-60 flex items-center justify-center p-4 backdrop-blur-sm">
              <div className="card w-full max-w-lg p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-lg font-bold text-zinc-100">Editar Ficha</h3>
                      <button onClick={() => setEditingFicha(null)} className="text-zinc-400 hover:text-zinc-200">
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  
                  <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                          <div>
                              <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Data</label>
                              <input 
                                  type="text" 
                                  className="input-field" 
                                  placeholder="DD-MM-AAAA"
                                  inputMode="numeric"
                                  value={editingFichaDateInput || ''}
                                  onChange={(e) => {
                                    const masked = maskDateInput(e.target.value);
                                    setEditingFichaDateInput(masked);
                                    if (!masked) {
                                      setEditingFicha((prev) => ({ ...(prev || {}), date: '' }));
                                      return;
                                    }
                                    const iso = parseDateBRToISO(masked);
                                    if (iso) setEditingFicha((prev) => ({ ...(prev || {}), date: iso }));
                                  }}
                              />
                          </div>
                          <div>
                              <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Hora</label>
                              <input 
                                  type="time" 
                                  className="input-field" 
                                  value={editingFicha.time || '12:00'}
                                  onChange={e => setEditingFicha({...editingFicha, time: e.target.value})}
                              />
                          </div>
                      </div>

                      <div>
                          <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Cliente</label>
                          <input 
                              type="text" 
                              className="input-field" 
                              value={editingFicha.clientName}
                              onChange={e => setEditingFicha({...editingFicha, clientName: e.target.value})}
                          />
                      </div>

                      <div>
                          <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">Observações</label>
                          <input 
                              type="text" 
                              className="input-field" 
                              placeholder="Ex: Vale, Sinal..." 
                              value={editingFicha.obs || ''}
                              onChange={e => setEditingFicha({...editingFicha, obs: e.target.value})}
                          />
                      </div>

                      <div className="border-t border-zinc-800 pt-4">
                           <div className="flex justify-between items-center mb-2">
                              <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider">Itens</label>
                              <button 
                                  onClick={() => setEditingFicha({
                                      ...editingFicha, 
                                      items: [...(editingFicha.items || []), { name: '', value: 0, method: 'pix', type: 'servico' }]
                                  })} 
                                  className="text-xs bg-yellow-500/10 text-yellow-200 border border-yellow-500/20 px-2 py-1 rounded hover:bg-yellow-500/15 transition-colors flex items-center gap-1"
                              >
                                  <Plus className="w-3 h-3" /> Adicionar
                              </button>
                           </div>
                           
                           <div className="space-y-3">
                              {(editingFicha.items || []).map((item, i) => (
                                <div key={i} className="card-muted p-3 relative group">
                                   <button 
                                      onClick={() => {
                                          const newItems = editingFicha.items.filter((_, idx) => idx !== i);
                                          setEditingFicha({...editingFicha, items: newItems});
                                      }}
                                      className="absolute -right-2 -top-2 bg-zinc-950/60 text-red-300 rounded-full p-1 shadow border border-zinc-800 opacity-0 group-hover:opacity-100 transition-opacity"
                                   >
                                      <X className="w-3 h-3" />
                                   </button>
                                   
                                   <div className="grid grid-cols-12 gap-2 mb-2">
                                      <div className="col-span-8">
                                          <input 
                                              type="text" 
                                              placeholder="Nome do serviço" 
                                              className="w-full input-field text-sm !py-1.5"
                                              value={item.name}
                                              onChange={e => {
                                                  const newItems = [...editingFicha.items];
                                                  newItems[i].name = e.target.value;
                                                  setEditingFicha({...editingFicha, items: newItems});
                                              }}
                                          />
                                      </div>
                                      <div className="col-span-4">
                                          <select 
                                              className="w-full input-field text-xs !py-1.5"
                                              value={item.type || 'servico'}
                                              onChange={e => {
                                                  const newItems = [...editingFicha.items];
                                                  newItems[i].type = e.target.value;
                                                  setEditingFicha({...editingFicha, items: newItems});
                                              }}
                                          >
                                              <option value="servico">Serviço</option>
                                              <option value="produto">Produto</option>
                                          </select>
                                      </div>
                                   </div>

                                   <div className="grid grid-cols-2 gap-2">
                                      <div className="relative">
                                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500 text-xs">R$</span>
                                            <input 
                                                type="number" 
                                                step="0.01" 
                                                className="w-full input-field text-sm text-right !py-1.5 pl-6"
                                                value={item.value}
                                                onChange={e => {
                                                    const newItems = [...editingFicha.items];
                                                    newItems[i].value = parseFloat(e.target.value) || 0;
                                                    setEditingFicha({...editingFicha, items: newItems});
                                                }}
                                            />
                                      </div>
                                      <select 
                                          className="w-full input-field text-xs !py-1.5"
                                          value={item.method}
                                          onChange={e => {
                                              const newItems = [...editingFicha.items];
                                              newItems[i].method = e.target.value;
                                              setEditingFicha({...editingFicha, items: newItems});
                                          }}
                                      >
                                          <option value="pix">Pix</option>
                                          <option value="dinheiro">Dinheiro</option>
                                          <option value="debito">Débito</option>
                                          <option value="credito_1x">Crédito 1x</option>
                                          <option value="credito_2x">Crédito 2x</option>
                                      </select>
                                   </div>
                                </div>
                              ))}
                           </div>
                      </div>

                      <div className="pt-4 flex gap-3">
                          <button 
                              onClick={() => setEditingFicha(null)}
                              className="flex-1 btn btn-secondary"
                          >
                              Cancelar
                          </button>
                          <button 
                              onClick={() => {
                                  const total = (editingFicha.items || []).reduce((acc, item) => acc + (item.value || 0), 0);
                                  handleUpdateFicha({...editingFicha, total});
                              }}
                              className="flex-1 btn btn-primary"
                          >
                              Salvar Alterações
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
}
