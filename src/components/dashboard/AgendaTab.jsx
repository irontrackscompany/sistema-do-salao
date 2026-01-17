'use client';
import { useState, useEffect, useRef } from 'react';
import { Plus, Calendar as CalendarIcon, Clock, User, Scissors, X, Trash2, Edit } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { formatDateBR, parseDateBRToISO } from '@/lib/date';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const TIME_STEP_MINUTES = 15;
const MINUTES_PER_DAY = 24 * 60;

const pad2 = (value) => String(value ?? '').padStart(2, '0');

const parseTimeToMinutes = (input) => {
  const raw = String(input ?? '').trim();
  if (!raw) return null;

  const hhmm = raw.match(/^\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?\s*$/);
  if (hhmm) {
    const h = Number(hhmm[1]);
    const m = Number(hhmm[2]);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    if (h < 0 || h > 23) return null;
    if (m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  const digits = raw.replace(/\D/g, '');
  if (digits.length === 3 || digits.length === 4) {
    const h = Number(digits.slice(0, digits.length - 2));
    const m = Number(digits.slice(-2));
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    if (h < 0 || h > 23) return null;
    if (m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  return null;
};

const formatMinutesToHHMM = (minutes) => {
  const mins = Number(minutes);
  if (!Number.isFinite(mins)) return '';
  const clamped = Math.min(Math.max(mins, 0), MINUTES_PER_DAY - 1);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
};

const roundMinutesToStep = (minutes, stepMinutes) => {
  const mins = Number(minutes);
  const step = Number(stepMinutes);
  if (!Number.isFinite(mins) || !Number.isFinite(step) || step <= 0) return null;
  const base = Math.min(Math.max(mins, 0), MINUTES_PER_DAY - 1);
  const rounded = Math.round(base / step) * step;
  const safe = rounded >= MINUTES_PER_DAY ? MINUTES_PER_DAY - step : rounded;
  return Math.min(Math.max(safe, 0), MINUTES_PER_DAY - 1);
};

const normalizeTimeHHMM = (time) => {
  const mins = parseTimeToMinutes(time);
  return mins === null ? '' : formatMinutesToHHMM(mins);
};

const getDefaultTimeHHMM = () => {
  const now = new Date();
  const minsNow = now.getHours() * 60 + now.getMinutes();
  const rounded = roundMinutesToStep(minsNow, TIME_STEP_MINUTES);
  return formatMinutesToHHMM(rounded ?? minsNow);
};

const buildTimeOptions = () => {
  const step = TIME_STEP_MINUTES;
  const result = [];
  for (let m = 0; m < MINUTES_PER_DAY; m += step) {
    result.push(formatMinutesToHHMM(m));
  }
  return result;
};

const BASE_TIME_OPTIONS = buildTimeOptions();

export default function AgendaTab() {
  const { user } = useAuth();
  const clientInputRef = useRef(null);
  const [formData, setFormData] = useState({
    date: '',
    time: '',
    prof: '',
    client: '',
    services: [],
    obs: ''
  });
  
  const [serviceInput, setServiceInput] = useState('');
  const [agendaItems, setAgendaItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [filterDate, setFilterDate] = useState('');
  const [formDateInput, setFormDateInput] = useState('');
  const [filterDateInput, setFilterDateInput] = useState('');
  const [currentAgendaTab, setCurrentAgendaTab] = useState('todas');

  const maskDateInput = (raw) => {
    const s = String(raw ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDateBR(s, '');
    const digits = s.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };

  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    const time = getDefaultTimeHHMM();
    setFormData((prev) => ({ ...prev, date: today, time }));
    setFilterDate(today);
  }, []);

  useEffect(() => {
    const next = formatDateBR(formData?.date, '');
    setFormDateInput((prev) => (prev === next ? prev : next));
  }, [formData?.date]);

  useEffect(() => {
    const next = formatDateBR(filterDate, '');
    setFilterDateInput((prev) => (prev === next ? prev : next));
  }, [filterDate]);

  // Fetch Agenda Items
  useEffect(() => {
    if (!filterDate) return;

    setLoading(true);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAgendaItems([]);
      setLoading(false);
      return () => {};
    }

    let cancelled = false;

    const load = async () => {
      try {
        const { data, error } = await supabase
          .from('agenda')
          .select('*')
          .eq('date', filterDate)
          .order('time');
        if (error) throw error;
        if (!cancelled) setAgendaItems(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Error fetching agenda:', error);
        if (!cancelled) toast.error('Erro ao buscar agenda.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    const channel = supabase
      .channel(`agenda-changes-${filterDate}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'agenda' },
        () => load()
      )
      .subscribe();

    return () => {
      cancelled = true;
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  }, [filterDate]);

  const addService = () => {
    const nextService = String(serviceInput ?? '').trim();
    if (!nextService) return;
    setFormData((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const existing = Array.isArray(safePrev?.services) ? safePrev.services : [];
      return { ...safePrev, services: [...existing, nextService] };
    });
    setServiceInput('');
  };

  const removeService = (index) => {
    setFormData((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const existing = Array.isArray(safePrev?.services) ? safePrev.services : [];
      return { ...safePrev, services: existing.filter((_, i) => i !== index) };
    });
  };

  const handleSave = async () => {
    if (!user) return toast.error("Faça login para agendar.");
    const timeHHMM = normalizeTimeHHMM(formData.time);
    if (!formData.date || !timeHHMM || !formData.prof || !formData.client) {
      return toast.error("Preencha Data, Hora, Profissional e Cliente");
    }
    const services = Array.isArray(formData?.services) ? formData.services : [];
    if (services.length === 0) return toast.error("Adicione pelo menos um serviço");

    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');

      const payload = {
        date: formData.date,
        time: timeHHMM,
        prof: formData.prof,
        client: formData.client,
        services,
        obs: formData.obs || null,
      };

      if (editingId) {
        const { error } = await supabase.from('agenda').update(payload).eq('id', editingId);
        if (error) throw error;
        toast.success('Agendamento atualizado!');
        setEditingId(null);
      } else {
        const id =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}_${Math.random().toString(16).slice(2)}`;
        const { error } = await supabase.from('agenda').insert({ id, ...payload });
        if (error) throw error;
        toast.success('Agendado com sucesso!');
      }
      
      setFormData(prev => ({ 
        ...prev, 
        time: getDefaultTimeHHMM(), 
        client: '', 
        services: [], 
        obs: '' 
      }));
    } catch (error) {
      console.error("Error saving agenda:", error);
      toast.error('Erro ao salvar: ' + (error?.message || 'Erro desconhecido'));
    }
  };

  const handleEdit = (item) => {
    if (!item || typeof item !== 'object') return;
    setEditingId(item.id);
    const time = normalizeTimeHHMM(item?.time);
    const services = Array.isArray(item?.services)
      ? item.services
      : item?.service
        ? [item.service]
        : [];
    setFormData({
      date: item.date,
      time,
      prof: item.prof,
      client: item.client,
      services,
      obs: item.obs || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir agendamento?")) return;
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const { error } = await supabase.from('agenda').delete().eq('id', id);
      if (error) throw error;
    } catch (error) {
      console.error("Error deleting agenda item:", error);
      toast.error('Erro ao excluir: ' + (error?.message || 'Erro desconhecido'));
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setFormData(prev => ({ 
      ...prev, 
      time: getDefaultTimeHHMM(), 
      client: '', 
      services: [], 
      obs: '' 
    }));
  };

  // Derived State for Tabs
  const collaborators = [...new Set(agendaItems.map(item => item?.prof).filter(Boolean))].sort();
  const filteredItems = currentAgendaTab === 'todas' 
    ? agendaItems 
    : agendaItems.filter(item => item.prof === currentAgendaTab);

  const selectedTime = normalizeTimeHHMM(formData?.time);
  const timeOptions = selectedTime && !BASE_TIME_OPTIONS.includes(selectedTime)
    ? [selectedTime, ...BASE_TIME_OPTIONS]
    : BASE_TIME_OPTIONS;

  const safeFormServices = Array.isArray(formData?.services) ? formData.services : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Form */}
      <div className="lg:col-span-4 space-y-6">
        <div className="card sticky top-6 border-t border-yellow-500/30 p-6 bg-[radial-gradient(800px_300px_at_0%_0%,var(--app-accent-glow),transparent_60%)]">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-[var(--app-fg)]">
              {editingId ? 'Editar Agendamento' : 'Novo Agendamento'}
            </h2>
            <div className="text-xs font-semibold bg-yellow-500/10 text-yellow-200 px-2 py-1 rounded border border-yellow-500/20">Agenda</div>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Dia</label>
              <div className="relative">
                <input 
                  type="text" 
                  className="input-field pl-8" 
                  placeholder="DD-MM-AAAA"
                  inputMode="numeric"
                  value={formDateInput || ''}
                  onChange={(e) => {
                    const masked = maskDateInput(e.target.value);
                    setFormDateInput(masked);
                    if (!masked) {
                      setFormData((prev) => ({ ...(prev || {}), date: '' }));
                      return;
                    }
                    const iso = parseDateBRToISO(masked);
                    if (iso) setFormData((prev) => ({ ...(prev || {}), date: iso }));
                  }}
                />
                <CalendarIcon className="w-4 h-4 absolute left-2.5 top-2.5 text-[var(--app-text-subtle)]" />
              </div>
            </div>
            
            <div>
              <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Hora</label>
              <div className="relative">
                <select
                  className="input-field pl-8"
                  value={selectedTime}
                  onChange={(e) => setFormData((prev) => ({ ...(prev || {}), time: e.target.value }))}
                >
                  <option value="" disabled>
                    Selecione...
                  </option>
                  {timeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <Clock className="w-4 h-4 absolute left-2.5 top-2.5 text-[var(--app-text-subtle)]" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Profissional</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Colaboradora"
                  value={formData.prof}
                  onChange={e => setFormData({...formData, prof: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Cliente</label>
                <div className="relative">
                  <input 
                    type="text" 
                    className="input-field pl-8" 
                    placeholder="Nome da Cliente"
                    ref={clientInputRef}
                    value={formData.client}
                    onChange={e => setFormData({...formData, client: e.target.value})}
                  />
                  <User className="w-4 h-4 absolute left-2.5 top-2.5 text-[var(--app-text-subtle)]" />
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-800/80 my-4 pt-4">
              <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-3">Serviços</label>
              
              <div className="space-y-2 mb-3">
                {safeFormServices.map((svc, i) => (
                  <div key={i} className="flex gap-2 items-center animate-in fade-in bg-zinc-950/30 p-2.5 rounded-lg border border-zinc-800 shadow-sm shadow-black/20">
                    <Scissors className="w-4 h-4 text-yellow-500" />
                    <span className="flex-grow text-sm text-[var(--app-fg)]">{svc}</span>
                    <button onClick={() => removeService(i)} className="text-[var(--app-text-muted)] hover:text-red-400 hover:bg-red-500/10 p-1 rounded-md transition-colors">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input 
                  type="text" 
                  className="input-field text-sm" 
                  placeholder="Adicionar serviço..."
                  value={serviceInput}
                  onChange={e => setServiceInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addService()}
                />
                <button onClick={addService} className="btn btn-secondary p-2 rounded-lg">
                  <Plus className="w-5 h-5 text-yellow-500" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Observações</label>
              <textarea 
                className="input-field h-20" 
                placeholder="Detalhes..."
                value={formData.obs}
                onChange={e => setFormData({...formData, obs: e.target.value})}
              ></textarea>
            </div>

            <div className="flex gap-2">
                <button 
                onClick={handleSave}
                className="btn btn-primary flex-grow py-3"
              >
                {editingId ? 'Salvar Alterações' : 'Agendar Horário'}
              </button>
              {editingId && (
                <button 
                  onClick={handleCancel}
                  className="btn btn-secondary w-full py-3"
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: List */}
      <div className="lg:col-span-8 space-y-6">
        <div className="card flex flex-col sm:flex-row justify-between items-center p-4 gap-4">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-yellow-500" />
            <span className="font-bold text-[var(--app-fg)]">Visualizar Dia:</span>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs bg-zinc-950/40 text-[var(--app-text-muted)] px-2 py-1 rounded-full border border-zinc-800 whitespace-nowrap">
              {filteredItems.length} itens
            </span>
          <input 
            type="text" 
            className="input-field w-full sm:w-auto"
            placeholder="DD-MM-AAAA"
            inputMode="numeric"
            value={filterDateInput || ''}
            onChange={(e) => {
              const masked = maskDateInput(e.target.value);
              setFilterDateInput(masked);
              if (!masked) {
                setFilterDate('');
                return;
              }
              const iso = parseDateBRToISO(masked);
              if (iso) setFilterDate(iso);
            }}
          />
          </div>
        </div>

        {/* Tabs */}
        <div className="card p-2 flex flex-wrap gap-1">
          <button 
            onClick={() => setCurrentAgendaTab('todas')}
            className={`nav-pill ${currentAgendaTab === 'todas' ? 'active' : ''}`}
          >
            📋 Todas
          </button>
          {collaborators.map(collab => (
            <button 
              key={collab}
              onClick={() => setCurrentAgendaTab(collab)}
              className={`nav-pill ${currentAgendaTab === collab ? 'active' : ''}`}
            >
              👤 {collab} <span className="ml-1 opacity-60">({agendaItems.filter(i => i.prof === collab).length})</span>
            </button>
          ))}
        </div>

        {/* List Items */}
        <div className="space-y-3 min-h-[220px]">
          {loading ? (
             <div className="text-center py-12"><div className="loading-spinner border-zinc-500 mx-auto"></div></div>
          ) : filteredItems.length === 0 ? (
             <div className="card p-8 border border-dashed border-zinc-800 text-center text-[var(--app-text-subtle)] flex flex-col items-center">
               <div className="bg-zinc-950/40 border border-zinc-800 rounded-full w-16 h-16 flex items-center justify-center mb-4">
                 <CalendarIcon className="w-8 h-8 opacity-30" />
               </div>
               <div className="text-sm font-semibold text-[var(--app-fg)]">Nenhum agendamento para este dia</div>
               <div className="text-xs mt-1">Use o formulário ao lado para criar um novo horário.</div>
               <button
                 type="button"
                 className="btn btn-primary mt-5"
                 onClick={() => {
                   try {
                     window?.scrollTo?.({ top: 0, behavior: 'smooth' });
                     clientInputRef.current?.focus?.();
                   } catch {}
                 }}
               >
                 Criar agendamento
               </button>
             </div>
          ) : (
            filteredItems.map(item => (
              <div key={item.id} className="card p-4 flex flex-col sm:flex-row gap-4 hover:border-yellow-500/20 hover:shadow-yellow-500/5 transition-all relative group">
                <div className="flex flex-col items-center justify-center bg-zinc-950/40 border border-zinc-800 rounded-xl p-3 min-w-[90px] text-center">
                  <span className="text-xl font-bold text-yellow-500">{normalizeTimeHHMM(item?.time)}</span>
                  <span className="text-[10px] uppercase font-semibold tracking-wider text-[var(--app-text-muted)]">Horário</span>
                </div>
                
                <div className="flex-grow space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-bold text-[var(--app-fg)] text-lg">{item?.client || 'Cliente'}</h3>
                      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--app-text-muted)]">
                        <span className="bg-zinc-950/40 border border-zinc-800 px-2 py-0.5 rounded text-xs font-medium text-zinc-300">Prof: {item?.prof || '-'}</span>
                        {item?.obs && <span className="text-yellow-200 bg-yellow-500/10 border border-yellow-500/20 px-2 py-0.5 rounded text-xs">Obs: {item.obs}</span>}
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    {(Array.isArray(item?.services) ? item.services : []).map((svc, i) => (
                      <span key={i} className="text-xs bg-zinc-950/30 text-zinc-200 px-2 py-1 rounded border border-zinc-800 font-medium">
                        {svc}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex sm:flex-col gap-2 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                   <button onClick={() => handleEdit(item)} className="btn btn-ghost p-2 text-[var(--app-text-muted)] hover:text-yellow-500 hover:bg-yellow-500/10" title="Editar">
                      <Edit className="w-4 h-4" />
                   </button>
                   <button onClick={() => handleDelete(item.id)} className="btn btn-ghost p-2 text-[var(--app-text-muted)] hover:text-red-400 hover:bg-red-500/10" title="Excluir">
                      <Trash2 className="w-4 h-4" />
                   </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
