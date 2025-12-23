'use client';
import { useState, useEffect } from 'react';
import { Search, Trash2, Edit } from 'lucide-react';
import { collection, query, onSnapshot, addDoc, updateDoc, deleteDoc, doc, Timestamp } from 'firebase/firestore';
import { db, appId } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const parseCurrency = (s) => {
  if (!s) return 0;
  const n = s.replace(/–/g, '-').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.');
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

export default function FichasTab() {
  const { user, isAdmin } = useAuth();
  const [fichas, setFichas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [clients, setClients] = useState([]);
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
    items: [{ name: '', value: 0, method: 'pix', type: 'servico' }] // Start with 1 item
  });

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

  // Fetch Clients for Datalist
  useEffect(() => {
    const q = query(collection(db, `artifacts/${appId}/public/data/clientes`));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = [];
      snapshot.forEach((doc) => items.push(doc.data().name));
      items.sort();
      setClients(items);
    });
    return () => unsubscribe();
  }, []);

  // Fetch Fichas
  useEffect(() => {
    if (!user) return;

    setLoading(true);
    const collectionRef = collection(db, `artifacts/${appId}/public/data/fichas`);
    const qAll = query(collectionRef);

    const unsubscribe = onSnapshot(qAll, (snapshot) => {
      const items = [];
      snapshot.forEach((d) => items.push({ id: d.id, ...d.data() }));

      items.sort((a, b) => {
        const da = a.dateTs?.toDate ? a.dateTs.toDate() : (parseYMD(a.date) || new Date(0));
        const db = b.dateTs?.toDate ? b.dateTs.toDate() : (parseYMD(b.date) || new Date(0));
        return db - da;
      });

      // Admin vê tudo; colaboradora vê apenas as suas, por lógica equivalente ao fechamento
      let finalItems = items;
      if (!isAdmin) {
        const uid = user.uid;
        const email = (user.email || '').toLowerCase();
        const emailName = email.split('@')[0];
        const display = (user.displayName || '').toLowerCase();

        const norm = (s) =>
          (s || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]/g, '');

        const nDisplay = norm(display);
        const nEmailName = norm(emailName);

        finalItems = items.filter((f) => {
          const prof = (f.professionalName || '');
          const nProf = norm(prof);

          const createdByMatch = f.createdBy && f.createdBy === uid;
          const creatorEmailMatch = f.creatorEmail && f.creatorEmail.toLowerCase() === email;

          const profExact =
            prof &&
            (prof.toLowerCase() === display ||
              prof.toLowerCase() === emailName ||
              prof.toLowerCase() === email);

          const profFuzzy =
            (nDisplay && (nProf.includes(nDisplay) || nDisplay.includes(nProf))) ||
            (nEmailName && (nProf.includes(nEmailName) || nEmailName.includes(nProf)));

          return createdByMatch || creatorEmailMatch || profExact || profFuzzy;
        });
      }

      setFichas(finalItems);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching fichas:", error);
      toast.error("Erro ao buscar fichas.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user, isAdmin]);

  const addItem = (type) => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, { name: '', value: 0, method: 'pix', type }]
    }));
  };

  const updateItem = (index, field, value) => {
    const newItems = [...formData.items];
    newItems[index][field] = field === 'value' ? parseFloat(value) || 0 : value;
    setFormData(prev => ({ ...prev, items: newItems }));
  };

  const removeItem = (index) => {
    const newItems = formData.items.filter((_, i) => i !== index);
    setFormData(prev => ({ ...prev, items: newItems }));
  };

  const calculateTotal = () => {
    return formData.items.reduce((acc, item) => acc + (item.value || 0), 0);
  };

  const handleSave = async () => {
    if (!user) return toast.error("Faça login para salvar.");
    if (!formData.professionalName || formData.items.length === 0) {
      return toast.error("Preencha o profissional e adicione serviços.");
    }

    setLoading(true);

    try {
      const total = calculateTotal();
      const payload = {
        ...formData,
        time: formData.time || '12:00',
        total,
        dateTs: (() => { try { const [y, m, d] = (formData.date || '').split('-').map(Number); return Timestamp.fromDate(new Date(y, (m || 1) - 1, d || 1)); } catch { return Timestamp.now(); } })(),
        updatedAt: Timestamp.now()
      };

      if (editingId) {
        await updateDoc(doc(db, `artifacts/${appId}/public/data/fichas`, editingId), payload);
        toast.success("Ficha atualizada!");
        setEditingId(null);
      } else {
        await addDoc(collection(db, `artifacts/${appId}/public/data/fichas`), {
          ...payload,
          createdBy: user.uid,
          creatorEmail: user.email,
          createdAt: Timestamp.now()
        });
        toast.success("Ficha salva!");
      }

      setFormData({
        date: new Date().toISOString().split('T')[0],
        clientName: '',
        professionalName: '',
        obs: '',
        items: [{ name: '', value: 0, method: 'pix', type: 'servico' }]
      });
    } catch (error) {
      console.error("Error saving ficha:", error);
      toast.error("Erro ao salvar: " + error.message);
    }
  };

  const handleEdit = (ficha) => {
    setEditingId(ficha.id);
    setFormData({
      date: ficha.date,
      time: ficha.time || '12:00',
      clientName: ficha.clientName,
      professionalName: ficha.professionalName,
      obs: ficha.obs || '',
      items: ficha.items || []
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir ficha?")) return;
    try {
      await deleteDoc(doc(db, `artifacts/${appId}/public/data/fichas`, id));
    } catch (error) {
      console.error("Error deleting ficha:", error);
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
      items: [{ name: '', value: 0, method: 'pix', type: 'servico' }]
    });
  };

  // Initialize with one item if empty and not editing
  // useEffect removed to avoid double initialization in strict mode. Initial state handles it.

  const filteredFichas = fichas.filter(f => {
    if (dateFilter === 'all') return true;
    if (dateFilter === 'week' && weekRange.start && weekRange.end) {
      // Use date string directly for week filter to match desktop logic exactly
      // weekRange is YYYY-MM-DD strings.
      // f.date is YYYY-MM-DD string.
      // Simple string comparison works reliably for ISO dates.
      // If we used timestamps, we'd need to be very careful with timezones.
      // Reverting to simple string comparison as requested to fix "partial values disappeared".
      const dStr = f.date;
      if (!dStr) return false;
      return dStr >= weekRange.start && dStr <= weekRange.end;
    }
    return true;
  }).filter(f => {
    if (!isAdmin || profFilter === 'todos') return true;
    return (f.professionalName || '').toLowerCase() === profFilter.toLowerCase();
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <datalist id="clients-list">
        {clients.map(c => <option key={c} value={c} />)}
      </datalist>

      <div className="lg:col-span-5">
        <div className="card sticky top-6 border-t-4 border-indigo-600 p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-gray-800">
              {editingId ? 'Editar Ficha' : 'Nova Ficha'}
            </h2>
            <div className="text-xs font-semibold bg-indigo-50 text-indigo-600 px-2 py-1 rounded">Atendimento</div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Data</label>
                  <input
                    type="date"
                    className="input-field"
                    value={formData.date}
                    onChange={e => setFormData({ ...formData, date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Hora</label>
                  <input
                    type="time"
                    className="input-field"
                    value={formData.time}
                    onChange={e => setFormData({ ...formData, time: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Profissional</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Nome"
                  value={formData.professionalName}
                  onChange={e => setFormData({ ...formData, professionalName: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Cliente</label>
              <input
                type="text"
                className="input-field"
                placeholder="Buscar cliente..."
                list="clients-list"
                value={formData.clientName}
                onChange={e => setFormData({ ...formData, clientName: e.target.value })}
              />
            </div>

            <div className="border-t border-gray-100 pt-4">
              <div className="flex justify-between items-center mb-2">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider">Itens</label>
                <div className="flex gap-2">
                  <button onClick={() => addItem('servico')} className="text-xs bg-indigo-50 text-indigo-600 px-2 py-1 rounded hover:bg-indigo-100">+ Serviço</button>
                  <button onClick={() => addItem('produto')} className="text-xs bg-green-50 text-green-600 px-2 py-1 rounded hover:bg-green-100">+ Produto</button>
                </div>
              </div>

              <div className="space-y-3 mb-4">
                {formData.items.map((item, i) => (
                  <div key={i} className="bg-gray-50 p-3 rounded-lg border border-gray-200 shadow-sm">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-lg w-6 text-center select-none">{item.type === 'servico' ? '✂️' : '🛍️'}</span>
                      <input
                        type="text"
                        placeholder={item.type === 'servico' ? "Corte..." : "Shampoo..."}
                        className="w-full input-field text-sm bg-white !py-1.5"
                        value={item.name}
                        onChange={e => updateItem(i, 'name', e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <div className="relative flex-grow">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0,00"
                          className="w-full input-field text-sm text-right bg-white !py-1.5 pl-8 font-bold text-gray-700"
                          value={item.value}
                          onChange={e => updateItem(i, 'value', e.target.value)}
                        />
                      </div>
                      <select
                        className="w-32 sm:w-[40%] input-field text-xs bg-white !py-1.5"
                        value={item.method}
                        onChange={e => updateItem(i, 'method', e.target.value)}
                      >
                        <option value="pix">Pix</option>
                        <option value="credito_1x">Créd. 1x</option>
                        <option value="credito_2x">Créd. 2x</option>
                        <option value="debito">Débito</option>
                        <option value="dinheiro">Dinheiro</option>
                      </select>
                      <button onClick={() => removeItem(i)} className="text-gray-400 hover:text-red-500 p-1">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center p-3 bg-gray-800 text-white rounded-lg mb-4">
                <span className="text-sm font-medium">Total</span>
                <span className="text-xl font-bold">R$ {calculateTotal().toFixed(2)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Observações</label>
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
                className={`btn btn-primary flex-grow py-3.5 shadow-lg border-none text-white ${editingId ? 'bg-gradient-to-r from-blue-600 to-indigo-600' : 'bg-gradient-to-r from-indigo-600 to-purple-600'}`}
              >
                {editingId ? 'Salvar Alterações' : 'Salvar Ficha'}
              </button>
              {editingId && (
                <button onClick={handleCancel} className="btn bg-gray-200 text-gray-700 px-4">
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7">
        <div className="card h-full p-6">
          <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
            <div className="flex items-center gap-4">
              <h2 className="text-lg font-bold text-gray-800">Histórico ({fichas.length})</h2>
              <div className="flex bg-gray-100 p-1 rounded-lg">
                <button
                  onClick={() => setDateFilter('week')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${dateFilter === 'week' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Semana
                </button>
                <button
                  onClick={() => setDateFilter('all')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${dateFilter === 'all' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Todas
                </button>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-gray-500">Profissional</span>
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
            <div className="relative w-full sm:w-64">
              <input type="text" className="input-field pl-8 py-1.5 text-sm" placeholder="Buscar..." />
              <Search className="w-3 h-3 absolute left-2.5 top-2.5 text-gray-400" />
            </div>
          </div>

          <div className="mb-4 w-full">
            <div className="bg-emerald-50 border border-emerald-100 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider">
                  Parcial a receber {dateFilter === 'week' ? 'na semana' : 'no período'}
                </div>
                <div className="text-2xl font-extrabold text-emerald-900 leading-tight">
                  R$ {partialNet.toFixed(2)}
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 items-baseline text-[11px] text-right sm:text-left">
                <span className="text-emerald-800">
                  Bruto serviços: <span className="font-semibold">R$ {partialGross.toFixed(2)}</span>
                </span>
                <span className="text-red-600">
                  (-) Retenção 30%: <span className="font-semibold">R$ {partialShare.toFixed(2)}</span>
                </span>
                {partialAdvances > 0 && (
                  <span className="text-red-600">
                    (-) Adiantamentos: <span className="font-semibold">R$ {partialAdvances.toFixed(2)}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-gray-100">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 text-gray-500 uppercase font-semibold text-xs">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Profissional</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3 text-right">Valor</th>
                  <th className="p-3 text-center">#</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan="5" className="p-8 text-center"><div className="loading-spinner border-gray-400 mx-auto"></div></td></tr>
                ) : filteredFichas.length === 0 ? (
                  <tr><td colSpan="5" className="p-4 text-center text-gray-400">Nenhuma ficha encontrada.</td></tr>
                ) : (
                  filteredFichas.map(f => (
                    <tr key={f.id} className="hover:bg-gray-50">
                      <td className="p-3 text-gray-500">
                        <div className="flex flex-col">
                          <span className="font-medium text-gray-900">
                            {(() => {
                              const d = f.dateTs?.toDate ? f.dateTs.toDate() : parseYMD(f.date);
                              return d ? d.toLocaleDateString('pt-BR') : 'Data inválida';
                            })()}
                          </span>
                          <span className="text-xs text-gray-500 font-medium">
                            {f.time || (f.createdAt?.toDate ? f.createdAt.toDate().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '00:00')}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 font-bold text-indigo-900">{f.professionalName}</td>
                      <td className="p-3 text-gray-800">
                        {f.clientName}
                        {f.obs && <div className="text-[10px] text-amber-600 bg-amber-50 px-1 rounded inline-block ml-1 max-w-[100px] truncate">{f.obs}</div>}
                      </td>
                      <td className="p-3 text-right font-bold text-gray-700">R$ {f.total.toFixed(2)}</td>
                      <td className="p-3 text-center">
                        <button onClick={() => handleEdit(f)} className="text-gray-400 hover:text-blue-500 p-1 mr-1" title="Editar">
                          <Edit className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleDelete(f.id)} className="text-gray-300 hover:text-red-500 p-1" title="Excluir">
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
    </div>
  );
}
