'use client';
import { useState, useEffect } from 'react';
import { Search, Trash2, Edit, Scissors, ShoppingBag, X } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { formatDateBR, parseDateBRToISO } from '@/lib/date';
import { toast } from 'sonner';

const PAYMENT_METHOD_ORDER = ['pix', 'dinheiro', 'debito', 'credito_1x', 'credito_2x'];

const toCents = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
};

const fromCents = (cents) => {
  const n = Number(cents);
  if (!Number.isFinite(n)) return 0;
  return n / 100;
};

const parseCurrency = (s) => {
  if (!s) return 0;
  const n = s.replace(/–/g, '-').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.');
  const v = parseFloat(n);
  return isNaN(v) ? 0 : v;
};

const formatCurrencyBR = (value) => {
  const n = Number(value) || 0;
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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

export default function FichasTab() {
  const { user, isAdmin } = useAuth();
  const [fichas, setFichas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [clients, setClients] = useState([]);

  const [fieldErrors, setFieldErrors] = useState({ professional: false, items: false });

  const [searchTerm, setSearchTerm] = useState('');
  const [serviceSearchTerm, setServiceSearchTerm] = useState('');
  const [serviceStart, setServiceStart] = useState('');
  const [serviceEnd, setServiceEnd] = useState('');
  const [serviceProfessionalFilter, setServiceProfessionalFilter] = useState('todas');
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceSearching, setServiceSearching] = useState(false);
  const [serviceSearchHasRun, setServiceSearchHasRun] = useState(false);
  const [serviceMatches, setServiceMatches] = useState([]);
  const [serviceSummary, setServiceSummary] = useState({ count: 0, total: 0 });

  const [dateInput, setDateInput] = useState('');

  const maskDateInput = (raw) => {
    const s = String(raw ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDateBR(s, '');
    const digits = s.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };
  const parseYMD = (s) => {
    if (!s) return null;
    const [y, m, d] = String(s).split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  };

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    clientName: '',
    professionalName: '',
    obs: '',
    payments: [{ method: 'pix', value: 0 }],
    items: [{ name: '', value: 0, method: 'pix', type: 'servico' }] // Start with 1 item
  });

  const sortFichasDesc = (list) => {
    const arr = Array.isArray(list) ? [...list] : [];
    arr.sort((a, b) => {
      const da = String(a?.date || '');
      const db = String(b?.date || '');
      if (da !== db) return db.localeCompare(da);
      const ta = String(a?.time || '');
      const tb = String(b?.time || '');
      if (ta !== tb) return tb.localeCompare(ta);
      const ia = String(a?.id || '');
      const ib = String(b?.id || '');
      return ib.localeCompare(ia);
    });
    return arr;
  };

  useEffect(() => {
    const next = formatDateBR(formData?.date, '');
    setDateInput((prev) => (prev === next ? prev : next));
  }, [formData?.date]);

  const [dateFilter, setDateFilter] = useState('week'); // 'week', 'all'
  const [weekRange, setWeekRange] = useState({ start: '', end: '' });
  const [profFilter, setProfFilter] = useState('todos');

  useEffect(() => {
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Monday
    const monday = new Date(now);
    monday.setDate(diff);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const formatDate = (d) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    setWeekRange({
      start: formatDate(monday),
      end: formatDate(sunday)
    });
  }, []);

  useEffect(() => {
    if (!weekRange?.start || !weekRange?.end) return;
    setServiceStart((prev) => (prev ? prev : weekRange.start));
    setServiceEnd((prev) => (prev ? prev : weekRange.end));
  }, [weekRange?.end, weekRange?.start]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setClients([]);
      return () => {};
    }

    let cancelled = false;

    const load = async () => {
      try {
        const { data, error } = await supabase.from('clientes').select('name').order('name');
        if (error) throw error;
        const names = (Array.isArray(data) ? data : [])
          .map((x) => x?.name)
          .filter(Boolean);
        if (!cancelled) setClients(names);
      } catch (e) {
        console.error('Error loading clients for fichas:', e);
      }
    };

    load();

    const channel = supabase
      .channel('clientes-changes-fichas')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clientes' },
        () => load()
      )
      .subscribe();

    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  }, []);

  useEffect(() => {
    if (!user) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFichas([]);
      setLoading(false);
      return () => {};
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);

        let queryBuilder = supabase
          .from('fichas')
          .select('*')
          .order('date', { ascending: false });

        if (!isAdmin) {
          const clauses = [];
          if (user?.uid) clauses.push(`created_by.eq.${user.uid}`);
          if (user?.email) clauses.push(`creator_email.eq.${user.email}`);
          if (clauses.length) queryBuilder = queryBuilder.or(clauses.join(','));
        }

        const { data, error } = await queryBuilder;
        if (error) throw error;

        const rows = Array.isArray(data) ? data : [];
        const mapped = rows.map((r) => ({
          id: r?.id,
          clientName: r?.client_name || '',
          professionalName: r?.professional_name || '',
          date: r?.date || '',
          time: r?.time || '12:00',
          obs: r?.obs || '',
          total: Number(r?.total) || 0,
          items: Array.isArray(r?.items) ? r.items : [],
          createdBy: r?.created_by || null,
          creatorEmail: r?.creator_email || null,
          createdAt: r?.created_at || null,
          updatedAt: r?.updated_at || null,
        }));

        if (!cancelled) setFichas(mapped);
      } catch (error) {
        console.error('Error fetching fichas:', error);
        if (!cancelled) toast.error('Erro ao buscar fichas.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    const channel = supabase
      .channel('fichas-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fichas' },
        () => load()
      )
      .subscribe();

    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  }, [user, isAdmin]);

  const addItem = (type) => {
    setFormData((prev) => {
      const prevItems = Array.isArray(prev?.items) ? prev.items : [];
      const payments = Array.isArray(prev?.payments) ? prev.payments : [];
      const method = String(payments?.[0]?.method || 'pix');
      return {
        ...prev,
        items: [...prevItems, { name: '', value: 0, method, type }],
      };
    });
  };

  const updateItem = (index, field, value) => {
    const currentItems = Array.isArray(formData?.items) ? [...formData.items] : [];
    if (!currentItems[index] || typeof currentItems[index] !== 'object') return;
    currentItems[index][field] = field === 'value' ? parseFloat(value) || 0 : value;
    setFormData((prev) => ({ ...prev, items: currentItems }));
  };

  const removeItem = (index) => {
    const currentItems = Array.isArray(formData?.items) ? formData.items : [];
    const newItems = currentItems.filter((_, i) => i !== index);
    setFormData((prev) => ({ ...prev, items: newItems }));
  };

  const calculateTotal = () => {
    const items = Array.isArray(formData?.items) ? formData.items : [];
    return items.reduce((acc, item) => acc + (Number(item?.value) || 0), 0);
  };

  const getPaymentsCentsInfo = () => {
    const items = Array.isArray(formData?.items) ? formData.items : [];
    const totalCents = items.reduce((sum, item) => sum + toCents(item?.value), 0);

    const rawPayments = (Array.isArray(formData?.payments) ? formData.payments : [])
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({
        method: String(p?.method || '').trim() || 'pix',
        cents: toCents(p?.value),
      }))
      .filter((p) => p.cents >= 0);

    const merged = [];
    const idxByMethod = new Map();
    for (const p of rawPayments) {
      const key = p.method;
      const idx = idxByMethod.get(key);
      if (idx === undefined) {
        idxByMethod.set(key, merged.length);
        merged.push({ method: key, cents: p.cents });
      } else {
        merged[idx].cents += p.cents;
      }
    }

    const paymentsCents = merged;
    const paymentsSumCents = paymentsCents.reduce((s, p) => s + (Number(p?.cents) || 0), 0);
    const remainingCents = totalCents - paymentsSumCents;
    return { totalCents, paymentsCents, paymentsSumCents, remainingCents };
  };

  const addPaymentRow = () => {
    setFormData((prev) => {
      const prevPayments = Array.isArray(prev?.payments) ? prev.payments : [];
      const used = new Set(prevPayments.map((p) => String(p?.method || '').trim()).filter(Boolean));
      const nextMethod = PAYMENT_METHOD_ORDER.find((m) => !used.has(m)) || 'pix';
      return { ...prev, payments: [...prevPayments, { method: nextMethod, value: 0 }] };
    });
  };

  const updatePaymentRow = (index, field, value) => {
    setFormData((prev) => {
      const prevPayments = Array.isArray(prev?.payments) ? [...prev.payments] : [];
      if (!prevPayments[index] || typeof prevPayments[index] !== 'object') return prev;
      prevPayments[index] = { ...prevPayments[index], [field]: value };
      return { ...prev, payments: prevPayments };
    });
  };

  const removePaymentRow = (index) => {
    setFormData((prev) => {
      const prevPayments = Array.isArray(prev?.payments) ? prev.payments : [];
      const next = prevPayments.filter((_, i) => i !== index);
      return { ...prev, payments: next.length ? next : [{ method: 'pix', value: 0 }] };
    });
  };

  useEffect(() => {
    const items = Array.isArray(formData?.items) ? formData.items : [];
    const total = items.reduce((sum, item) => sum + (Number(item?.value) || 0), 0);
    setFormData((prev) => {
      const prevPayments = Array.isArray(prev?.payments) ? prev.payments : [];
      if (prevPayments.length !== 1) return prev;
      const method = String(prevPayments?.[0]?.method || 'pix');
      const current = Number(prevPayments?.[0]?.value) || 0;
      if (Number.isFinite(current) && Math.abs(current - total) < 0.005) return prev;
      return { ...prev, payments: [{ method, value: total }] };
    });
  }, [formData?.items]);

  const handleSave = async () => {
    if (!user) return toast.error("Faça login para salvar.");
    const items = Array.isArray(formData?.items) ? formData.items : [];
    const sanitizedItems = items
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        type: String(item?.type || 'servico'),
        name: String(item?.name || ''),
        cents: toCents(item?.value),
      }))
      .filter((it) => it.cents > 0);

    const { totalCents, paymentsCents, remainingCents } = getPaymentsCentsInfo();

    if (totalCents <= 0) {
      toast.error('Adicione pelo menos um serviço com valor maior que zero.');
      return;
    }

    if (!paymentsCents.length) {
      toast.error('Adicione pelo menos uma forma de pagamento.');
      return;
    }

    if (remainingCents !== 0) {
      const abs = Math.abs(remainingCents);
      const label = remainingCents > 0 ? 'Falta distribuir' : 'Excedeu';
      toast.error(`${label} R$ ${formatCurrencyBR(fromCents(abs))} no pagamento.`);
      return;
    }

    const paymentsForAllocation = paymentsCents.map((p) => ({ method: p.method, cents: p.cents }));
    const expandedItems = [];
    for (const it of sanitizedItems) {
      let remaining = it.cents;
      while (remaining > 0) {
        let idx = paymentsForAllocation.findIndex((p) => (Number(p?.cents) || 0) > 0);
        if (idx < 0) break;
        const p = paymentsForAllocation[idx];
        const take = Math.min(remaining, Number(p.cents) || 0);
        if (take <= 0) break;
        expandedItems.push({
          type: it.type,
          name: it.name,
          method: String(p.method || 'pix'),
          value: fromCents(take),
        });
        remaining -= take;
        p.cents -= take;
      }
      if (remaining > 0) {
        toast.error('Não foi possível distribuir o pagamento. Verifique os valores.');
        return;
      }
    }

    const nextErrors = { professional: false, items: false };

    if (!formData?.professionalName) {
      nextErrors.professional = true;
    }

    const hasItemWithValue = expandedItems.some((item) => (Number(item?.value) || 0) > 0);
    if (!expandedItems.length || !hasItemWithValue) {
      nextErrors.items = true;
    }

    if (nextErrors.professional || nextErrors.items) {
      setFieldErrors(nextErrors);
      if (nextErrors.professional && nextErrors.items) {
        toast.error("Preencha o profissional e adicione pelo menos um serviço com valor.");
      } else if (nextErrors.professional) {
        toast.error("Informe o profissional do atendimento.");
      } else {
        toast.error("Adicione pelo menos um serviço com valor maior que zero.");
      }
      return;
    }

    setFieldErrors({ professional: false, items: false });

    setSaving(true);
    setLoading(true);

    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');

      const total = calculateTotal();
      const payload = {
        client_name: formData.clientName || null,
        professional_name: formData.professionalName || null,
        date: formData.date || null,
        time: formData.time || '12:00',
        obs: formData.obs || null,
        items: expandedItems,
        total,
        created_by: user.uid || null,
        creator_email: user.email || null,
      };
      const sanitizedPayload = { ...payload };
      try {
        delete sanitizedPayload.updated_at;
        delete sanitizedPayload.updatedAt;
      } catch {}

      if (editingId) {
        const { error } = await supabase.from('fichas').update(sanitizedPayload).eq('id', editingId);
        if (error) throw error;

        const updatedFicha = {
          id: editingId,
          clientName: formData?.clientName || '',
          professionalName: formData?.professionalName || '',
          date: formData?.date || '',
          time: formData?.time || '12:00',
          obs: formData?.obs || '',
          total,
          items: expandedItems,
        };
        setFichas((prev) =>
          sortFichasDesc(
            (Array.isArray(prev) ? prev : []).map((f) => {
              if (f?.id !== editingId) return f;
              return {
                ...f,
                ...updatedFicha,
              };
            })
          )
        );
        toast.success('Ficha atualizada!');
        setEditingId(null);
      } else {
        const id =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}_${Math.random().toString(16).slice(2)}`;
        const { error } = await supabase
          .from('fichas')
          .insert({ id, ...sanitizedPayload, created_at: new Date().toISOString() });
        if (error) throw error;

        const newFicha = {
          id,
          clientName: formData?.clientName || '',
          professionalName: formData?.professionalName || '',
          date: formData?.date || '',
          time: formData?.time || '12:00',
          obs: formData?.obs || '',
          total,
          items: expandedItems,
          createdBy: user?.uid || null,
          creatorEmail: user?.email || null,
          createdAt: new Date().toISOString(),
          updatedAt: null,
        };
        setFichas((prev) => sortFichasDesc([newFicha, ...(Array.isArray(prev) ? prev : []).filter((f) => f?.id !== id)]));
        toast.success('Ficha salva!');
      }

      setFormData({
        date: new Date().toISOString().split('T')[0],
        time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        clientName: '',
        professionalName: '',
        obs: '',
        payments: [{ method: 'pix', value: 0 }],
        items: [{ name: '', value: 0, method: 'pix', type: 'servico' }]
      });
    } catch (error) {
      const message =
        (error && typeof error === 'object' && 'message' in error && error.message) ||
        (typeof error === 'string' ? error : null) ||
        'Erro desconhecido';
      console.error('Error saving ficha:', error);
      toast.error('Erro ao salvar: ' + message);
    } finally {
      setSaving(false);
      setLoading(false);
    }
  };

  const handleEdit = (ficha) => {
    if (!ficha?.id) return;
    const existingItems = Array.isArray(ficha?.items) ? ficha.items : [];

    const paymentTotals = new Map();
    const aggregated = new Map();

    for (const it of existingItems) {
      if (!it || typeof it !== 'object') continue;
      const type = String(it?.type || 'servico');
      const name = String(it?.name || '');
      const cents = toCents(it?.value);
      if (cents <= 0) continue;

      const method = String(it?.method || '').trim() || 'pix';
      paymentTotals.set(method, (paymentTotals.get(method) || 0) + cents);

      const key = `${type}||${name}`;
      aggregated.set(key, {
        type,
        name,
        cents: (aggregated.get(key)?.cents || 0) + cents,
      });
    }

    const payments = (() => {
      const keys = [...paymentTotals.keys()];
      keys.sort((a, b) => {
        const ia = PAYMENT_METHOD_ORDER.indexOf(a);
        const ib = PAYMENT_METHOD_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
      if (!keys.length) return [{ method: 'pix', value: 0 }];
      return keys.map((k) => ({ method: k, value: fromCents(paymentTotals.get(k) || 0) }));
    })();

    const uiItems = [...aggregated.values()].map((x) => ({
      type: x.type,
      name: x.name,
      value: fromCents(x.cents || 0),
      method: String(payments?.[0]?.method || 'pix'),
    }));

    setEditingId(ficha.id);
    setFormData({
      date: ficha.date,
      time: ficha.time || '12:00',
      clientName: ficha.clientName,
      professionalName: ficha.professionalName,
      obs: ficha.obs || '',
      payments,
      items: uiItems.length ? uiItems : [{ name: '', value: 0, method: String(payments?.[0]?.method || 'pix'), type: 'servico' }]
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir ficha?")) return;
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const { error } = await supabase.from('fichas').delete().eq('id', id);
      if (error) throw error;
      setFichas((prev) => (Array.isArray(prev) ? prev : []).filter((f) => f?.id !== id));
      if (editingId === id) setEditingId(null);
      toast.success('Ficha excluída!');
    } catch (error) {
      console.error("Error deleting ficha:", error);
      const message =
        (error && typeof error === 'object' && 'message' in error && error.message) ||
        (typeof error === 'string' ? error : null) ||
        'Erro desconhecido';
      toast.error('Erro ao excluir: ' + message);
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setFormData({
      date: new Date().toISOString().split('T')[0],
      time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      clientName: '',
      professionalName: '',
      obs: '',
      payments: [{ method: 'pix', value: 0 }],
      items: [{ name: '', value: 0, method: 'pix', type: 'servico' }]
    });
  };

  const normalizeText = (value) =>
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const normalizedSearch = normalizeText(searchTerm);
  const MIN_SERVICE_TERM_LENGTH = 2;

  const escapeCSVField = (value) => {
    const raw = String(value ?? '');
    const needsQuotes = /[;\n\r"]/.test(raw);
    const escaped = raw.replace(/"/g, '""');
    return needsQuotes ? `"${escaped}"` : escaped;
  };

  const safeFilenamePart = (value) => {
    const normalized = String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    return normalized || 'servicos';
  };

  const exportServiceMatchesCSV = () => {
    const rows = Array.isArray(serviceMatches) ? serviceMatches : [];
    if (!rows.length) {
      toast.error('Não há resultados para exportar.');
      return;
    }

    const periodStart = String(serviceStart || '').trim();
    const periodEnd = String(serviceEnd || '').trim();
    const term = String(serviceSearchTerm || '').trim();
    const prof = isAdmin ? String(serviceProfessionalFilter || 'todas') : 'todas';

    const header = ['Data', 'Hora', 'Profissional', 'Cliente', 'Serviço', 'Método', 'Valor (R$)'];
    const lines = [header.map(escapeCSVField).join(';')];

    for (const r of rows) {
      const formattedDate = (() => {
        const d = parseYMD(r?.date);
        return d ? formatDateBR(d, 'Data inválida') : 'Data inválida';
      })();
      const line = [
        formattedDate,
        r?.time || '',
        r?.professionalName || '',
        r?.clientName || '',
        r?.serviceName || '',
        r?.method || '',
        formatCurrencyBR(r?.value),
      ];
      lines.push(line.map(escapeCSVField).join(';'));
    }

    lines.push('');
    lines.push(escapeCSVField('Resumo') + ';' + escapeCSVField('') + ';' + escapeCSVField('') + ';' + escapeCSVField('') + ';' + escapeCSVField('') + ';' + escapeCSVField('') + ';' + escapeCSVField(''));
    lines.push([escapeCSVField('Encontrados'), escapeCSVField(serviceSummary?.count ?? rows.length)].join(';'));
    lines.push([escapeCSVField('Total (R$)'), escapeCSVField(formatCurrencyBR(serviceSummary?.total ?? 0))].join(';'));
    lines.push([escapeCSVField('Período'), escapeCSVField(`${periodStart} a ${periodEnd}`)].join(';'));
    if (isAdmin) lines.push([escapeCSVField('Profissional'), escapeCSVField(prof)].join(';'));
    lines.push([escapeCSVField('Serviço buscado'), escapeCSVField(term)].join(';'));

    const csv = `\uFEFF${lines.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const fileTerm = safeFilenamePart(term);
    const filePeriod = safeFilenamePart(`${periodStart}-${periodEnd}`);
    const fileProf = isAdmin && prof !== 'todas' ? `-${safeFilenamePart(prof)}` : '';
    const filename = `servicos-${fileTerm}-${filePeriod}${fileProf}.csv`;

    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast.success('CSV exportado.');
    } catch (e) {
      console.error('Error exporting CSV:', e);
      toast.error('Erro ao exportar CSV.');
    } finally {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  };

  const buildServiceMatches = ({ sourceFichas, start, end, term, professionalFilter }) => {
    const safeFichas = Array.isArray(sourceFichas) ? sourceFichas : [];
    const normalizedTerm = normalizeText(term);
    const normalizedProfessional =
      professionalFilter && professionalFilter !== 'todas' ? normalizeText(professionalFilter) : '';
    const rows = [];
    let total = 0;

    for (const f of safeFichas) {
      const date = String(f?.date || '');
      if (!date || date < start || date > end) continue;
      if (normalizedProfessional) {
        const profName = normalizeText(f?.professionalName);
        if (!profName || profName !== normalizedProfessional) continue;
      }
      const items = Array.isArray(f?.items) ? f.items : [];
      for (const it of items) {
        const type = String(it?.type || 'servico');
        if (type && type !== 'servico') continue;
        const name = String(it?.name || '');
        if (!name) continue;
        if (!normalizeText(name).includes(normalizedTerm)) continue;
        const value = Number(it?.value) || 0;
        total += value;
        rows.push({
          fichaId: f?.id || '',
          date,
          time: String(f?.time || ''),
          professionalName: String(f?.professionalName || ''),
          clientName: String(f?.clientName || ''),
          serviceName: name,
          method: String(it?.method || 'pix'),
          value,
        });
      }
    }

    rows.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return String(b.time || '').localeCompare(String(a.time || ''));
    });

    return { rows, total };
  };

  const handleServiceSearch = async () => {
    const term = String(serviceSearchTerm || '').trim();
    const start = String(serviceStart || '').trim();
    const end = String(serviceEnd || '').trim();
    const professionalFilter = String(serviceProfessionalFilter || 'todas');

    if (!term || normalizeText(term).length < MIN_SERVICE_TERM_LENGTH) {
      toast.error(`Informe o serviço (mínimo ${MIN_SERVICE_TERM_LENGTH} caracteres).`);
      return;
    }
    if (!start || !end) {
      toast.error('Selecione a data de início e fim.');
      return;
    }
    if (start > end) {
      toast.error('O início não pode ser maior que o fim.');
      return;
    }

    setServiceSearchHasRun(true);
    setServiceSearching(true);
    try {
      const supabase = getSupabaseClient();
      const canQuery =
        !!supabase && !!user && typeof user === 'object' && (isAdmin || !!user?.uid || !!user?.email);

      let sourceFichas = fichas;

      if (canQuery) {
        let queryBuilder = supabase
          .from('fichas')
          .select('id, client_name, professional_name, date, date_ts, obs, total, items, created_by, creator_email, created_at')
          .gte('date', start)
          .lte('date', end)
          .order('date', { ascending: false });

        if (!isAdmin) {
          const clauses = [];
          if (user?.uid) clauses.push(`created_by.eq.${user.uid}`);
          if (user?.email) clauses.push(`creator_email.eq.${user.email}`);
          if (clauses.length) queryBuilder = queryBuilder.or(clauses.join(','));
        }

        const { data, error } = await queryBuilder;
        if (error) throw error;

        const rows = Array.isArray(data) ? data : [];
        sourceFichas = rows.map((r) => ({
          id: r?.id,
          clientName: r?.client_name || '',
          professionalName: r?.professional_name || '',
          date: r?.date || '',
          time: r?.time || '',
          obs: r?.obs || '',
          total: Number(r?.total) || 0,
          items: Array.isArray(r?.items) ? r.items : [],
          createdBy: r?.created_by || null,
          creatorEmail: r?.creator_email || null,
          createdAt: r?.created_at || null,
        }));
      }

      const { rows, total } = buildServiceMatches({ sourceFichas, start, end, term, professionalFilter });
      setServiceMatches(rows);
      setServiceSummary({ count: rows.length, total });
    } catch (e) {
      console.error('Error searching service:', e);
      toast.error('Erro ao buscar serviço no período.');
    } finally {
      setServiceSearching(false);
    }
  };

  const handleServiceClear = () => {
    setServiceSearchTerm('');
    setServiceProfessionalFilter('todas');
    setServiceMatches([]);
    setServiceSummary({ count: 0, total: 0 });
    setServiceSearchHasRun(false);
    if (weekRange?.start) setServiceStart(weekRange.start);
    if (weekRange?.end) setServiceEnd(weekRange.end);
  };

  const handleOpenServiceModal = () => {
    if (weekRange?.start) setServiceStart((prev) => (prev ? prev : weekRange.start));
    if (weekRange?.end) setServiceEnd((prev) => (prev ? prev : weekRange.end));
    setServiceSearchTerm('');
    setServiceProfessionalFilter('todas');
    setServiceMatches([]);
    setServiceSummary({ count: 0, total: 0 });
    setServiceSearchHasRun(false);
    setServiceModalOpen(true);
  };

  const handleCloseServiceModal = () => {
    setServiceModalOpen(false);
  };

  const filteredFichas = fichas.filter(f => {
    if (dateFilter === 'all') return true;
    if (dateFilter === 'week' && weekRange.start && weekRange.end) {
      const dStr = f.date;
      if (!dStr) return false;
      return dStr >= weekRange.start && dStr <= weekRange.end;
    }
    return true;
  }).filter(f => {
    if (!isAdmin || profFilter === 'todos') return true;
    return (f.professionalName || '').toLowerCase() === profFilter.toLowerCase();
  }).filter((f) => {
    if (!normalizedSearch) return true;
    const items = Array.isArray(f?.items) ? f.items : [];
    const haystack = normalizeText(
      [
        f?.clientName,
        f?.professionalName,
        f?.obs,
        f?.date,
        ...items.map((it) => it?.name),
      ]
        .filter(Boolean)
        .join(' ')
    );
    return haystack.includes(normalizedSearch);
  });

  let partialGross = 0;
  let partialAdvances = 0;

  filteredFichas.forEach(f => {
    if (f.items && Array.isArray(f.items)) {
      f.items.forEach(item => {
        if (item.type === 'servico' || !item.type) {
          partialGross += item.value || 0;
        }
      });
    }

    if (f.obs) {
      const advSum = extractAdvances(f.obs);
      if (advSum) partialAdvances += advSum;
    }
  });

  const partialShare = partialGross * 0.30;
  const partialNetRaw = partialGross - partialShare - partialAdvances;
  const partialNet = partialNetRaw > 0 ? partialNetRaw : 0;

  const paymentsInfo = getPaymentsCentsInfo();
  const hasValidItems =
    Array.isArray(formData?.items) && formData.items.some((item) => (Number(item?.value) || 0) > 0);
  const paymentsBalanced =
    Number.isFinite(Number(paymentsInfo?.totalCents)) &&
    Number.isFinite(Number(paymentsInfo?.remainingCents)) &&
    paymentsInfo.totalCents > 0 &&
    paymentsInfo.remainingCents === 0;
  const isSaveDisabled = !!saving || !formData?.professionalName || !hasValidItems || !paymentsBalanced;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <datalist id="clients-list">
        {clients.map(c => <option key={c} value={c} />)}
      </datalist>

      <div className="lg:col-span-5">
        <div className="card sticky top-6 border-t border-yellow-500/30 p-6 bg-[radial-gradient(800px_300px_at_0%_0%,var(--app-accent-glow),transparent_60%)]">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-[var(--app-fg)]">
              {editingId ? 'Editar Ficha' : 'Nova Ficha'}
            </h2>
            <div className="text-xs font-semibold bg-yellow-500/10 text-yellow-200 px-2 py-1 rounded border border-yellow-500/20">Atendimento</div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Data</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="DD-MM-AAAA"
                    inputMode="numeric"
                    value={dateInput || ''}
                    onChange={(e) => {
                      const masked = maskDateInput(e.target.value);
                      setDateInput(masked);
                      if (!masked) {
                        setFormData((prev) => ({ ...(prev || {}), date: '' }));
                        return;
                      }
                      const iso = parseDateBRToISO(masked);
                      if (iso) setFormData((prev) => ({ ...(prev || {}), date: iso }));
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Hora</label>
                  <input
                    type="time"
                    className="input-field"
                    value={formData.time}
                    onChange={e => setFormData({ ...formData, time: e.target.value })}
                  />
                </div>
              </div>
              <div>

                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Profissional</label>
                <input
                  type="text"
                  className={`input-field ${fieldErrors.professional ? 'border-red-500/70 focus:ring-red-500/40' : ''}`}
                  placeholder="Nome da profissional (não da cliente)"
                  value={formData.professionalName}
                  onChange={e => {
                    setFormData({ ...formData, professionalName: e.target.value });
                    if (fieldErrors.professional) setFieldErrors(prev => ({ ...prev, professional: false }));
                  }}
                />
                {fieldErrors.professional && (
                  <p className="mt-1 text-[11px] text-red-400 font-medium">Informe o nome da profissional.</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Cliente</label>
              <input
                type="text"
                className="input-field"
                placeholder="Buscar cliente..."
                list="clients-list"
                value={formData.clientName}
                onChange={e => setFormData({ ...formData, clientName: e.target.value })}
              />
            </div>

            <div className="border-t border-zinc-800/80 pt-4">
              <div className="flex justify-between items-center mb-2">
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider">Itens</label>
                <div className="flex gap-2">
                  <button onClick={() => addItem('servico')} className="text-xs bg-yellow-500/10 text-yellow-500 px-2 py-1 rounded border border-yellow-500/20 hover:bg-yellow-500/15 transition-colors">+ Serviço</button>
                  <button onClick={() => addItem('produto')} className="text-xs bg-emerald-500/10 text-emerald-300 px-2 py-1 rounded border border-emerald-500/20 hover:bg-emerald-500/15 transition-colors">+ Produto</button>
                </div>
              </div>

              <div className="space-y-3 mb-4">
                {formData.items.map((item, i) => (
                  <div
                    key={i}
                    className={`card-muted p-3 ${fieldErrors.items ? 'ring-1 ring-red-500/60' : ''}`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-6 h-6 flex items-center justify-center rounded-md bg-zinc-900/80 text-[var(--app-text-subtle)]">
                        {item.type === 'servico' ? (
                          <Scissors className="w-3.5 h-3.5" />
                        ) : (
                          <ShoppingBag className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <input
                        type="text"
                        placeholder={item.type === 'servico' ? "Corte..." : "Shampoo..."}
                        className="w-full input-field text-sm !py-1.5"
                        value={item.name}
                        onChange={e => updateItem(i, 'name', e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <div className="relative flex-grow">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-text-subtle)] text-xs">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0,00"
                          className={`w-full input-field text-sm text-right !py-1.5 pl-8 font-bold ${fieldErrors.items ? 'border-red-500/70 focus:ring-red-500/40' : ''}`}
                          value={item.value}
                          onChange={e => {
                            updateItem(i, 'value', e.target.value);
                            if (fieldErrors.items) setFieldErrors(prev => ({ ...prev, items: false }));
                          }}
                        />
                      </div>
                      <button onClick={() => removeItem(i)} className="text-[var(--app-text-muted)] hover:text-red-400 hover:bg-red-500/10 p-1 rounded-md transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center p-3 bg-zinc-950/40 border border-zinc-800 text-[var(--app-fg)] rounded-xl mb-4">
                <span className="text-sm font-medium text-[var(--app-text-muted)]">Total</span>
                <span className="text-xl font-bold text-yellow-500">R$ {formatCurrencyBR(calculateTotal())}</span>
              </div>

              <div className="mb-4">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider">Pagamentos</label>
                  <button
                    type="button"
                    onClick={addPaymentRow}
                    className="text-xs bg-yellow-500/10 text-yellow-500 px-2 py-1 rounded border border-yellow-500/20 hover:bg-yellow-500/15 transition-colors flex items-center gap-1"
                  >
                    + Forma
                  </button>
                </div>

                <div className="space-y-2">
                  {(Array.isArray(formData?.payments) ? formData.payments : [{ method: 'pix', value: 0 }]).map((p, idx) => (
                    <div key={`${p?.method || 'm'}-${idx}`} className="flex items-center gap-2">
                      <select
                        className="w-36 input-field text-xs !py-1.5"
                        value={String(p?.method || 'pix')}
                        onChange={(e) => updatePaymentRow(idx, 'method', e.target.value)}
                      >
                        <option value="pix">Pix</option>
                        <option value="dinheiro">Dinheiro</option>
                        <option value="debito">Débito</option>
                        <option value="credito_1x">Créd. 1x</option>
                        <option value="credito_2x">Créd. 2x</option>
                      </select>

                      <div className="relative flex-grow">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-text-subtle)] text-xs">R$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="w-full input-field text-sm text-right !py-1.5 pl-8 font-bold"
                          value={p?.value ?? 0}
                          onChange={(e) => updatePaymentRow(idx, 'value', e.target.value)}
                        />
                      </div>

                      {Array.isArray(formData?.payments) && formData.payments.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => removePaymentRow(idx)}
                          className="text-[var(--app-text-muted)] hover:text-red-400 hover:bg-red-500/10 p-1 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="mt-2 text-xs flex items-center justify-between">
                  <span className="text-[var(--app-text-muted)]">
                    Somatório: <span className="font-semibold text-[var(--app-fg)]">R$ {formatCurrencyBR(fromCents(paymentsInfo?.paymentsSumCents || 0))}</span>
                  </span>
                  {paymentsInfo?.remainingCents ? (
                    <span className={paymentsInfo.remainingCents > 0 ? 'text-red-300' : 'text-yellow-300'}>
                      {paymentsInfo.remainingCents > 0 ? 'Falta' : 'Excedeu'}:{' '}
                      <span className="font-semibold">R$ {formatCurrencyBR(fromCents(Math.abs(paymentsInfo.remainingCents)))}</span>
                    </span>
                  ) : (
                    <span className="text-emerald-300 font-semibold">OK</span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Observações</label>
              <textarea
                className="input-field h-16"
                placeholder="Detalhes..."
                value={formData.obs}
                onChange={e => setFormData({ ...formData, obs: e.target.value })}
              ></textarea>
            </div>

              <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={isSaveDisabled}
                className={`btn btn-primary flex-grow py-3.5 text-base ${isSaveDisabled ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Salvar Ficha'}
              </button>
              {editingId && (
                <button onClick={handleCancel} className="btn btn-secondary px-4">
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        <div className="card h-full p-6">
          <div className="flex flex-col sm:flex-row sm:flex-wrap justify-between items-start mb-6 gap-4 min-w-0">
            <div className="flex items-center gap-4 flex-wrap min-w-0">
              <h2 className="text-lg font-bold text-[var(--app-fg)]">Histórico ({fichas.length})</h2>
              <div className="flex bg-zinc-950/40 border border-zinc-800 p-1 rounded-full">
                <button
                  onClick={() => setDateFilter('week')}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-all ${dateFilter === 'week' ? 'bg-yellow-500/15 text-yellow-200 border border-yellow-500/25 shadow-sm shadow-yellow-500/10' : 'text-[var(--app-text-muted)] hover:bg-zinc-800/60 border border-transparent'}`}
                >
                  Semana
                </button>
                <button
                  onClick={() => setDateFilter('all')}
                  className={`px-3 py-1 text-xs font-medium rounded-full transition-all ${dateFilter === 'all' ? 'bg-yellow-500/15 text-yellow-200 border border-yellow-500/25 shadow-sm shadow-yellow-500/10' : 'text-[var(--app-text-muted)] hover:bg-zinc-800/60 border border-transparent'}`}
                >
                  Todas
                </button>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2">

                  <span className="text-[11px] text-[var(--app-text-muted)]">Profissional</span>
                  <select
                    className="input-field text-xs !py-1"
                    value={profFilter}
                    onChange={e => setProfFilter(e.target.value)}
                  >
                    <option value="todos">Todos</option>
                    {[...new Set(fichas.map(f => f.professionalName).filter(Boolean))]
                      .sort((a, b) => a.localeCompare(b))
                      .map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                  </select>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto min-w-0">
              <button type="button" onClick={handleOpenServiceModal} className="btn btn-secondary whitespace-nowrap">
                <Search className="w-4 h-4" />
                Serviços
              </button>
              <div className="relative w-full sm:w-64 min-w-0">
                <input
                  type="text"
                  className="input-field pl-8 py-1.5 text-sm w-full"
                  placeholder="Buscar..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                <Search className="w-3 h-3 absolute left-2.5 top-2.5 text-[var(--app-text-subtle)]" />
              </div>
            </div>
          </div>

          <div className="mb-4 w-full">
            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider">
                  Parcial a receber {dateFilter === 'week' ? 'na semana' : 'no período'}
                </div>
                <div className="text-2xl font-extrabold text-emerald-200 leading-tight">
                  R$ {partialNet.toFixed(2)}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 items-baseline text-[11px] text-right sm:text-left">
                <span className="text-emerald-300">
                  Bruto serviços: <span className="font-semibold">R$ {partialGross.toFixed(2)}</span>
                </span>
                <span className="text-red-300">
                  (-) Retenção 30%: <span className="font-semibold">R$ {partialShare.toFixed(2)}</span>
                </span>
                {partialAdvances > 0 && (
                  <span className="text-red-300">
                    (-) Adiantamentos: <span className="font-semibold">R$ {partialAdvances.toFixed(2)}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-800">
            <table className="w-full text-sm text-left">
              <thead className="bg-zinc-950/40 text-[var(--app-text-muted)] uppercase font-semibold text-xs">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Profissional</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3 text-center">#</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {loading ? (
                  <tr><td colSpan="5" className="p-8 text-center"><div className="loading-spinner border-zinc-500 mx-auto"></div></td></tr>
                ) : filteredFichas.length === 0 ? (
                  <tr><td colSpan="5" className="p-4 text-center text-[var(--app-text-subtle)]">Nenhuma ficha encontrada.</td></tr>
                ) : (
                  filteredFichas.map(f => (
                    <tr key={f.id} className="hover:bg-zinc-950/30 transition-colors">
                      <td className="p-3 text-[var(--app-text-muted)]">
                        <div className="flex flex-col">
                          <span className="font-medium text-[var(--app-fg)]">
                            {(() => {
                              const d = parseYMD(f.date);
                              return d ? formatDateBR(d, 'Data inválida') : 'Data inválida';
                            })()}
                          </span>
                          <span className="text-xs text-[var(--app-text-subtle)] font-medium">
                            {f.time || '12:00'}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 font-semibold text-yellow-500">{f.professionalName}</td>
                      <td className="p-3 text-[var(--app-fg)]">
                        {f.clientName}
                        {f.obs && (
                          <div className="mt-0.5 text-[10px] text-yellow-300 bg-yellow-500/5 border border-yellow-500/20 px-1 py-[1px] rounded inline-block ml-1 align-top">
                            {f.obs}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-right font-bold text-[var(--app-fg)]">R$ {formatCurrencyBR(f.total)}</td>
                      <td className="p-3 text-center">
                        <button onClick={() => handleEdit(f)} className="btn btn-ghost p-1 text-[var(--app-text-muted)] hover:text-yellow-500 hover:bg-yellow-500/10 mr-1" title="Editar">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDelete(f.id)} className="btn btn-ghost p-1 text-[var(--app-text-muted)] hover:text-red-400 hover:bg-red-500/10" title="Excluir">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {serviceModalOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            try {
              if (e?.target === e?.currentTarget) handleCloseServiceModal();
            } catch {}
          }}
        >
          <div className="card w-full max-w-5xl p-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold text-[var(--app-fg)]">Serviços</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportServiceMatchesCSV}
                  disabled={!Array.isArray(serviceMatches) || serviceMatches.length === 0 || serviceSearching}
                  className={`btn btn-secondary ${(!Array.isArray(serviceMatches) || serviceMatches.length === 0 || serviceSearching) ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  Exportar CSV
                </button>
                <button
                  type="button"
                  onClick={handleCloseServiceModal}
                  className="text-[var(--app-text-muted)] hover:text-[var(--app-fg)]"
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5">
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Serviço</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Ex.: Selagem"
                  value={serviceSearchTerm}
                  onChange={(e) => setServiceSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleServiceSearch();
                  }}
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Início</label>
                <input
                  type="date"
                  className="input-field"
                  value={serviceStart}
                  onChange={(e) => setServiceStart(e.target.value)}
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Fim</label>
                <input
                  type="date"
                  className="input-field"
                  value={serviceEnd}
                  onChange={(e) => setServiceEnd(e.target.value)}
                />
              </div>

              <div className="lg:col-span-12 flex flex-col sm:flex-row sm:items-end gap-3">
                {isAdmin && (
                  <div className="w-full sm:w-72">
                    <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Profissional</label>
                    <select
                      className="input-field"
                      value={serviceProfessionalFilter}
                      onChange={(e) => setServiceProfessionalFilter(e.target.value)}
                    >
                      <option value="todas">Todas</option>
                      {[...new Set((Array.isArray(fichas) ? fichas : []).map((f) => f?.professionalName).filter(Boolean))]
                        .sort((a, b) => String(a).localeCompare(String(b)))
                        .map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="flex gap-2 sm:ml-auto">
                  <button
                    type="button"
                    onClick={handleServiceSearch}
                    disabled={serviceSearching}
                    className={`btn btn-primary ${serviceSearching ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    {serviceSearching ? 'Buscando...' : 'Buscar'}
                  </button>
                  <button type="button" onClick={handleServiceClear} className="btn btn-secondary">
                    Limpar
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-6">
              {serviceSearchHasRun && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="text-xs text-[var(--app-text-muted)]">
                      Encontrados: <span className="font-semibold text-[var(--app-fg)]">{serviceSummary.count}</span>
                    </div>
                    <div className="text-xs text-[var(--app-text-muted)]">
                      Total: <span className="font-semibold text-yellow-500">R$ {formatCurrencyBR(serviceSummary.total)}</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-zinc-800">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-zinc-950/40 text-[var(--app-text-muted)] uppercase font-semibold text-xs">
                        <tr>
                          <th className="p-3">Data</th>
                          <th className="p-3">Profissional</th>
                          <th className="p-3">Cliente</th>
                          <th className="p-3">Serviço</th>
                          <th className="p-3">Método</th>
                          <th className="p-3 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800">
                        {serviceSearching ? (
                          <tr>
                            <td colSpan="6" className="p-6 text-center">
                              <div className="loading-spinner border-zinc-500 mx-auto"></div>
                            </td>
                          </tr>
                        ) : serviceMatches.length === 0 ? (
                          <tr>
                            <td colSpan="6" className="p-4 text-center text-[var(--app-text-subtle)]">
                              Nenhum resultado para este serviço no período.
                            </td>
                          </tr>
                        ) : (
                          serviceMatches.map((r, idx) => (
                            <tr key={`${r.fichaId || 'f'}-${idx}`} className="hover:bg-zinc-950/30 transition-colors">
                              <td className="p-3 text-[var(--app-text-muted)]">
                                {(() => {
                                  const d = parseYMD(r.date);
                                  return d ? formatDateBR(d, 'Data inválida') : 'Data inválida';
                                })()}
                                {r.time ? <span className="ml-2 text-xs text-[var(--app-text-subtle)]">{r.time}</span> : null}
                              </td>
                              <td className="p-3 font-semibold text-yellow-500">{r.professionalName || '-'}</td>
                              <td className="p-3 text-[var(--app-fg)]">{r.clientName || '-'}</td>
                              <td className="p-3 text-[var(--app-fg)]">{r.serviceName || '-'}</td>
                              <td className="p-3 text-[var(--app-text-muted)]">{r.method || '-'}</td>
                              <td className="p-3 text-right font-bold text-[var(--app-fg)]">R$ {formatCurrencyBR(r.value)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
