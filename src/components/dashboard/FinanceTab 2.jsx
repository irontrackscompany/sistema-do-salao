'use client';
import { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, Timestamp } from 'firebase/firestore';
import { db, appId } from '@/lib/firebase';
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
  
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    desc: '',
    category: 'insumos',
    type: 'out',
    value: ''
  });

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

    // Fetch Fichas (Services & Products)
    const fichasCol = collection(db, `artifacts/${appId}/public/data/fichas`);
    const qFichasStr = query(
        fichasCol,
        where('date', '>=', startOfMonth),
        where('date', '<=', endOfMonth)
    );
    const qFichasTs = query(
        fichasCol,
        where('dateTs', '>=', Timestamp.fromDate(startDateObj)),
        where('dateTs', '<=', Timestamp.fromDate(new Date(endDateObj.getFullYear(), endDateObj.getMonth(), endDateObj.getDate(), 23, 59)))
    );

    // Fetch Expenses (Manual Entries)
    const qExpenses = query(
        collection(db, `artifacts/${appId}/public/data/expenses`),
        where('date', '>=', startOfMonth),
        where('date', '<=', endOfMonth)
    );

    // Combine Streams (using getDocs for simplicity in React Effect, or parallel onSnapshot)
    // For real-time updates on both, we need two listeners.
    
    let fichasData = [];
    let expensesData = [];

    const applyFichasSnap = (snap) => {
        fichasData = [];
        snap.forEach(doc => {
            const d = doc.data();
            // Process Items
            let serviceTotal = 0;
            if (d.items && Array.isArray(d.items)) {
                d.items.forEach(item => {
                    if (item.type === 'produto') {
                        fichasData.push({ 
                            id: doc.id + '_' + item.name, // Pseudo ID
                            date: d.date || (d.dateTs?.toDate ? d.dateTs.toDate().toISOString().split('T')[0] : ''), 
                            desc: `Venda: ${item.name} (${d.clientName})`, 
                            category: 'venda_extra', 
                            value: item.value, 
                            type: 'in', 
                            isSystem: true 
                        });
                    } else { 
                        serviceTotal += item.value; 
                    }
                });
            } else { 
                serviceTotal = d.total; 
            }

            if (serviceTotal > 0) {
                fichasData.push({ 
                    id: doc.id, 
                    date: d.date || (d.dateTs?.toDate ? d.dateTs.toDate().toISOString().split('T')[0] : ''), 
                    desc: `Atendimento: ${d.clientName}`, 
                    category: 'Serviços', 
                    value: serviceTotal, 
                    type: 'in', 
                    isSystem: true 
                });
            }
        });
        mergeAndSetData();
    };
    const unsubscribeFichasStr = onSnapshot(qFichasStr, applyFichasSnap);
    const unsubscribeFichasTs = onSnapshot(qFichasTs, applyFichasSnap);

    const unsubscribeExpenses = onSnapshot(qExpenses, (snap) => {
        expensesData = [];
        snap.forEach(doc => {
            const d = doc.data();
            expensesData.push({ 
                id: doc.id, 
                ...d, 
                type: d.type || 'out', 
                isSystem: false 
            });
        });
        mergeAndSetData();
    });

    const mergeAndSetData = () => {
        const all = [...fichasData, ...expensesData];
        all.sort((a, b) => new Date(b.date) - new Date(a.date));
        
        let totalIn = 0;
        let totalOut = 0;
        all.forEach(t => {
            if (t.type === 'in') totalIn += t.value;
            else totalOut += t.value;
        });

        setTransactions(all);
        setSummary({ in: totalIn, out: totalOut, balance: totalIn - totalOut });
        setLoading(false);
    };

    return () => {
        unsubscribeFichasStr();
        unsubscribeFichasTs();
        unsubscribeExpenses();
    };
  }, [currentMonth, user]);

  const handleSave = async () => {
    if (!user) return toast.error("Faça login.");
    if (!formData.desc || !formData.value) return toast.error("Preencha descrição e valor");

    try {
      const collectionRef = collection(db, `artifacts/${appId}/public/data/expenses`);
      const payload = {
        ...formData,
        value: parseFloat(formData.value) || 0,
        createdAt: Timestamp.now()
      };

      if (editingId) {
        await updateDoc(doc(db, `artifacts/${appId}/public/data/expenses`, editingId), payload);
        toast.success("Lançamento atualizado!");
        setEditingId(null);
      } else {
        await addDoc(collectionRef, payload);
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
      await deleteDoc(doc(db, `artifacts/${appId}/public/data/expenses`, id));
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
       <div className="lg:col-span-12">
          <div className="card border-t-4 border-gray-800 p-6">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-gray-800">Fluxo de Caixa</h2>
                <input 
                  type="month" 
                  className="input-field w-auto" 
                  value={currentMonth}
                  onChange={(e) => setCurrentMonth(e.target.value)}
                />
             </div>
             
             <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="bg-green-50 p-4 rounded-xl border border-green-100">
                   <span className="text-xs font-bold text-green-600 uppercase tracking-wider">Entradas</span>
                   <div className="text-2xl font-bold text-green-700">R$ {summary.in.toFixed(2)}</div>
                </div>
                <div className="bg-red-50 p-4 rounded-xl border border-red-100">
                   <span className="text-xs font-bold text-red-600 uppercase tracking-wider">Saídas</span>
                   <div className="text-2xl font-bold text-red-700">R$ {summary.out.toFixed(2)}</div>
                </div>
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">

                   <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Saldo</span>
                   <div className={`text-2xl font-bold ${summary.balance >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
                     R$ {summary.balance.toFixed(2)}
                   </div>
                </div>
             </div>

             <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 mb-6">
                <h3 className="text-sm font-bold text-gray-700 mb-3">{editingId ? 'Editar Lançamento' : 'Novo Lançamento Manual'}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
                    <div>
                        <label className="text-xs text-gray-700 block mb-1">Data</label>
                        <input 
                          type="date" 
                          className="input-field py-1.5 text-sm" 
                          value={formData.date}
                          onChange={e => setFormData({...formData, date: e.target.value})}
                        />
                    </div>
                    <div className="md:col-span-2">
                        <label className="text-xs text-gray-700 block mb-1">Descrição</label>
                        <input 
                          type="text" 
                          className="input-field py-1.5 text-sm" 
                          placeholder="Ex: Conta de Luz" 
                          value={formData.desc}
                          onChange={e => setFormData({...formData, desc: e.target.value})}
                        />
                    </div>
                    <div>
                        <label className="text-xs text-gray-700 block mb-1">Categoria</label>
                        <select 
                          className="input-field py-1.5 text-sm"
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
                        <label className="text-xs text-gray-700 block mb-1">Tipo</label>
                        <select 
                          className="input-field py-1.5 text-sm"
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
	                        <label className="text-xs text-gray-700 block mb-1">Valor (R$)</label>
                        <input 
                          type="number" 
                          step="0.01" 
                          className="input-field py-1.5 text-sm font-bold" 
                          placeholder="0,00" 
                          value={formData.value}
                          onChange={e => setFormData({...formData, value: e.target.value})}
                        />
                    </div>
	                    <button 
	                      onClick={handleSave}
	                      className="btn btn-primary h-[38px] px-6 text-sm shadow-sm bg-gradient-to-r from-indigo-600 to-purple-600 border-none text-white"
	                    >
                      {editingId ? 'Atualizar' : '➕ Lançar'}
                    </button>
                    {editingId && (
                        <button onClick={handleCancel} className="btn bg-gray-200 text-gray-700 h-[38px] px-4">
                            Cancelar
                        </button>
                    )}
                </div>
             </div>

             <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-sm text-left">
                   <thead className="bg-gray-100 text-gray-600 text-xs uppercase">
                      <tr>
                         <th className="p-3">Data</th>
                         <th className="p-3">Descrição</th>
                         <th className="p-3">Categoria</th>
                         <th className="p-3 text-right">Valor</th>
                         <th className="p-3 text-center">#</th>
                      </tr>
                   </thead>
	                   <tbody className="bg-white divide-y divide-gray-100">
	                      {loading ? (
	                         <tr><td colSpan="5" className="p-8 text-center"><div className="loading-spinner border-gray-500 mx-auto"></div></td></tr>
	                      ) : transactions.length === 0 ? (
	                         <tr><td colSpan="5" className="p-4 text-center text-gray-600">Sem lançamentos.</td></tr>
                      ) : (
                        transactions.map(t => (
	                            <tr key={t.id} className="hover:bg-gray-50">
	                                <td className="p-3 font-mono text-gray-600">{t.date.split('-').reverse().slice(0, 2).join('/')}</td>
                                <td className="p-3 font-medium text-gray-800">
                                    {t.desc}
                                    {t.isSystem && <span className="text-[10px] text-indigo-500 bg-indigo-50 px-1 ml-2 rounded">Auto</span>}
                                </td>
	                                <td className="p-3 text-xs text-gray-600 uppercase">{catMap[t.category] || t.category}</td>
                                <td className={`p-3 text-right font-bold ${t.type === 'in' ? 'text-green-600' : 'text-red-600'}`}>
                                    {t.type === 'in' ? '+' : '-'} R$ {t.value.toFixed(2)}
                                </td>
	                                <td className="p-3 text-center flex justify-center items-center gap-1">
	                                    {!t.isSystem && (
	                                        <>
	                                            <button onClick={() => handleEdit(t)} className="text-gray-500 hover:text-blue-500 p-1" title="Editar">
                                                <Edit className="w-4 h-4" />
                                            </button>
	                                            <button onClick={() => handleDelete(t.id)} className="text-gray-500 hover:text-red-500 p-1" title="Excluir">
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
