'use client';
import { useState, useEffect } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { formatDateBR, parseDateBRToISO } from '@/lib/date';
import { Trash2, Edit } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export default function FinanceTab() {
  const { user } = useAuth();
  const [currentMonth, setCurrentMonth] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState({ in: 0, out: 0, balance: 0 });
  const [editingId, setEditingId] = useState(null);

  const [dateInput, setDateInput] = useState('');

  const maskDateInput = (raw) => {
    const s = String(raw ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDateBR(s, '');
    const digits = s.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };
  
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    desc: '',
    category: 'insumos',
    type: 'out',
    value: ''
  });

  useEffect(() => {
    const next = formatDateBR(formData?.date, '');
    setDateInput((prev) => (prev === next ? prev : next));
  }, [formData?.date]);

  useEffect(() => {
    setCurrentMonth(new Date().toISOString().slice(0, 7));
  }, []);

  // Fetch Finance Data
  useEffect(() => {
    if (!user || !currentMonth) return;

    setLoading(true);
    const [yStr, mStr] = currentMonth.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const startDateObj = new Date(y, m - 1, 1);
    const endDateObj = new Date(y, m, 0);
    const toStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const startOfMonth = toStr(startDateObj);
    const endOfMonth = toStr(endDateObj);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setTransactions([]);
      setSummary({ in: 0, out: 0, balance: 0 });
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        const [fichasRes, expensesRes] = await Promise.all([
          supabase
            .from('fichas')
            .select('id,date,client_name,items,total')
            .gte('date', startOfMonth)
            .lte('date', endOfMonth),
          supabase
            .from('expenses')
            .select('*')
            .gte('date', startOfMonth)
            .lte('date', endOfMonth),
        ]);

        if (fichasRes.error) throw fichasRes.error;
        if (expensesRes.error) throw expensesRes.error;

        const fichasRows = Array.isArray(fichasRes.data) ? fichasRes.data : [];
        const expensesRows = Array.isArray(expensesRes.data) ? expensesRes.data : [];

        const fichasData = [];
        fichasRows.forEach((row) => {
          const items = Array.isArray(row?.items) ? row.items : [];
          let serviceTotal = 0;
          items.forEach((item) => {
            if (item?.type === 'produto') {
              fichasData.push({
                id: `${row.id}_${item?.name || 'produto'}`,
                date: row.date || '',
                desc: `Venda: ${item?.name || 'Produto'} (${row?.client_name || ''})`,
                category: 'venda_extra',
                value: Number(item?.value) || 0,
                type: 'in',
                isSystem: true,
              });
            } else {
              serviceTotal += Number(item?.value) || 0;
            }
          });

          if (!items.length) serviceTotal = Number(row?.total) || 0;

          if (serviceTotal > 0) {
            fichasData.push({
              id: row.id,
              date: row.date || '',
              desc: `Atendimento: ${row?.client_name || ''}`,
              category: 'Serviços',
              value: serviceTotal,
              type: 'in',
              isSystem: true,
            });
          }
        });

        const expensesData = expensesRows.map((d) => ({
          id: d.id,
          ...d,
          type: d?.type || 'out',
          isSystem: false,
        }));

        const all = [...fichasData, ...expensesData];
        all.sort((a, b) => new Date(b.date) - new Date(a.date));

        let totalIn = 0;
        let totalOut = 0;
        all.forEach((t) => {
          const v = Number(t?.value) || 0;
          if (t?.type === 'in') totalIn += v;
          else totalOut += v;
        });

        if (!cancelled) {
          setTransactions(all);
          setSummary({ in: totalIn, out: totalOut, balance: totalIn - totalOut });
        }
      } catch (error) {
        console.error('Error loading finance data:', error);
        if (!cancelled) toast.error('Erro ao carregar fluxo de caixa.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [currentMonth, user]);

  const handleSave = async () => {
    if (!user) return toast.error("Faça login.");
    if (!formData.desc || !formData.value) return toast.error("Preencha descrição e valor");

    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const payload = {
        ...formData,
        value: parseFloat(formData.value) || 0,
        created_at: new Date().toISOString(),
      };

      if (editingId) {
        const { error } = await supabase.from('expenses').update(payload).eq('id', editingId);
        if (error) throw error;
        toast.success("Lançamento atualizado!");
        setEditingId(null);
      } else {
        const id =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}_${Math.random().toString(16).slice(2)}`;
        const { error } = await supabase.from('expenses').insert({ id, ...payload });
        if (error) throw error;
        toast.success("Lançamento salvo!");
      }
      
      setFormData({
        date: new Date().toISOString().split('T')[0],
        desc: '',
        category: 'insumos',
        type: 'out',
        value: ''
      });
    } catch (error) {
      console.error("Error saving expense:", error);
      toast.error("Erro ao salvar: " + error.message);
    }
  };

  const handleEdit = (t) => {
    if (t.isSystem) return alert("Este item é gerado automaticamente por uma Ficha.");
    if (hasValeMarker(t?.desc)) return alert("Este lançamento é um Vale e não deve ser editado por aqui (usado no desconto do fechamento).");
    setEditingId(t.id);
    setFormData({
        date: t.date,
        desc: t.desc,
        category: t.category,
        type: t.type,
        value: t.value
    });
    // Scroll to form (top)
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir lançamento?")) return;
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const { error } = await supabase.from('expenses').delete().eq('id', id);
      if (error) throw error;
      toast.success("Lançamento excluído.");
    } catch (error) {
      console.error("Error deleting expense:", error);
      toast.error("Erro ao excluir.");
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setFormData({
        date: new Date().toISOString().split('T')[0],
        desc: '',
        category: 'insumos',
        type: 'out',
        value: ''
    });
  };

  const catMap = { 'insumos': 'Insumos', 'pessoal': 'Pessoal', 'fixas': 'Fixas', 'marketing': 'Mkt', 'venda_extra': 'Venda', 'outros': 'Outros' };
  const cleanValeMarker = (desc) => {
    const s = String(desc ?? '');
    return s.replace(/\s*\[VALE(?:\|period=[^\]]+)?\]\s*$/i, '').trim();
  };
  const hasValeMarker = (desc) => /\[VALE(?:\|period=[^\]]+)?\]\s*$/i.test(String(desc ?? ''));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
       <div className="lg:col-span-12">
          <div className="card border-t border-yellow-500/30 p-6 bg-[radial-gradient(900px_320px_at_0%_0%,var(--app-accent-glow),transparent_60%)]">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-[var(--app-fg)] tracking-tight">Fluxo de Caixa</h2>
                <input 
                  type="month" 
                  className="input-field w-auto focus:border-yellow-500 focus:ring-yellow-500/30" 
                  value={currentMonth}
                  onChange={(e) => setCurrentMonth(e.target.value)}
                />
             </div>
             
             <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="card p-4">
                   <span className="text-xs font-bold text-[var(--app-text-muted)] uppercase tracking-wider">Entradas</span>
                   <div className="text-2xl font-bold text-emerald-400">R$ {summary.in.toFixed(2)}</div>
                </div>
                <div className="card p-4">
                   <span className="text-xs font-bold text-[var(--app-text-muted)] uppercase tracking-wider">Saídas</span>
                   <div className="text-2xl font-bold text-rose-400">R$ {summary.out.toFixed(2)}</div>
                </div>
                <div className="card p-4">
                   <span className="text-xs font-bold text-[var(--app-text-muted)] uppercase tracking-wider">Saldo</span>
                   <div className={`text-2xl font-bold ${summary.balance >= 0 ? 'text-yellow-500' : 'text-rose-400'}`}>
                     R$ {summary.balance.toFixed(2)}
                   </div>
                </div>
             </div>

             <div className="card-muted p-4 mb-6">
               <h3 className="text-sm font-bold text-[var(--app-fg)] mb-3">{editingId ? 'Editar Lançamento' : 'Novo Lançamento Manual'}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
                    <div>
                        <label className="text-xs text-[var(--app-text-muted)] block mb-1">Data</label>
                        <input 
                          type="text" 
                          className="input-field py-1.5 text-sm focus:border-yellow-500 focus:ring-yellow-500/30" 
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
                    <div className="md:col-span-2">
                        <label className="text-xs text-[var(--app-text-muted)] block mb-1">Descrição</label>
                        <input 
                          type="text" 
                          className="input-field py-1.5 text-sm focus:border-yellow-500 focus:ring-yellow-500/30" 
                          placeholder="Ex: Conta de Luz" 
                          value={formData.desc}
                          onChange={e => setFormData({...formData, desc: e.target.value})}
                        />
                    </div>
                    <div>
                        <label className="text-xs text-[var(--app-text-muted)] block mb-1">Categoria</label>
                        <select 
                          className="input-field py-1.5 text-sm focus:border-yellow-500 focus:ring-yellow-500/30"
                          value={formData.category}
                          onChange={e => setFormData({...formData, category: e.target.value})}
                        >
                            <option value="insumos">Insumos</option>
                            <option value="pessoal">Pessoal</option>
                            <option value="fixas">Fixas</option>
                            <option value="marketing">Marketing</option>
                            <option value="outros">Outros</option>
                        </select>
                    </div>
                    <div>
                        <label className="text-xs text-[var(--app-text-muted)] block mb-1">Tipo</label>
                        <select 
                          className="input-field py-1.5 text-sm focus:border-yellow-500 focus:ring-yellow-500/30"
                          value={formData.type}
                          onChange={e => setFormData({...formData, type: e.target.value})}
                        >
                            <option value="out">Saída (-)</option>
                            <option value="in">Entrada (+)</option>
                        </select>
                    </div>
                </div>
                <div className="flex items-end gap-3 mt-3">
                    <div className="flex-grow">
                        <label className="text-xs text-[var(--app-text-muted)] block mb-1">Valor (R$)</label>
                        <input 
                          type="number" 
                          step="0.01" 
                          className="input-field py-1.5 text-sm font-bold focus:border-yellow-500 focus:ring-yellow-500/30" 
                          placeholder="0,00" 
                          value={formData.value}
                          onChange={e => setFormData({...formData, value: e.target.value})}
                        />
                    </div>
                    <button 
                      onClick={handleSave}
                      className="btn h-[38px] px-6 bg-yellow-500 text-zinc-950 hover:bg-yellow-400 shadow-lg shadow-yellow-500/20"
                    >
                      {editingId ? 'Atualizar' : '➕ Lançar'}
                    </button>
                    {editingId && (
                        <button onClick={handleCancel} className="btn btn-secondary h-[38px] px-4">
                            Cancelar
                        </button>
                    )}
                </div>
             </div>

             <div className="overflow-x-auto rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)]">
                <table className="w-full text-sm text-left">
                   <thead className="bg-[var(--app-surface-2)] text-[var(--app-text-muted)] text-xs uppercase">
                      <tr>
                         <th className="p-3">Data</th>
                         <th className="p-3">Descrição</th>
                         <th className="p-3">Categoria</th>
                         <th className="p-3 text-right">Valor</th>
                         <th className="p-3 text-center">#</th>
                      </tr>
                   </thead>
                   <tbody className="divide-y divide-[var(--app-border)]">
                      {loading ? (
                         <tr><td colSpan="5" className="p-8 text-center"><div className="loading-spinner border-yellow-500/40 mx-auto"></div></td></tr>
                      ) : transactions.length === 0 ? (
                         <tr><td colSpan="5" className="p-4 text-center text-[var(--app-text-subtle)]">Sem lançamentos.</td></tr>
                      ) : (
                        transactions.map(t => (
                            <tr key={t.id} className="hover:bg-[var(--app-surface-2)] transition-colors">
                                <td className="p-3 font-mono text-[var(--app-text-muted)]">{formatDateBR(t?.date, 'Data inválida')}</td>
                                <td className="p-3 font-medium text-[var(--app-fg)]">
                                    {cleanValeMarker(t.desc)}
                                    {hasValeMarker(t.desc) && (
                                      <span className="text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 ml-2 rounded">
                                        Vale
                                      </span>
                                    )}
                                    {t.isSystem && <span className="text-[10px] text-yellow-500 bg-yellow-500/10 border border-yellow-500/20 px-1.5 py-0.5 ml-2 rounded">Auto</span>}
                                </td>
                                <td className="p-3 text-xs text-[var(--app-text-muted)] uppercase">{catMap[t.category] || t.category}</td>
                                <td className={`p-3 text-right font-bold ${t.type === 'in' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {t.type === 'in' ? '+' : '-'} R$ {t.value.toFixed(2)}
                                </td>
                                <td className="p-3 text-center flex justify-center items-center gap-1">
                                    {!t.isSystem && (
                                        <>
                                            <button onClick={() => handleEdit(t)} className="text-[var(--app-text-subtle)] hover:text-yellow-500 p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500/30 rounded" title="Editar">
                                                <Edit className="w-4 h-4" />
                                            </button>
                                            <button onClick={() => handleDelete(t.id)} className="text-[var(--app-text-subtle)] hover:text-rose-400 p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/30 rounded" title="Excluir">
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </>
                                    )}
                                </td>
                            </tr>
                        ))
                      )}
                   </tbody>
                </table>
             </div>
          </div>
       </div>
    </div>
  );
}
