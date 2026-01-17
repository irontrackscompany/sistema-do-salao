'use client';
import { useState, useEffect } from 'react';
import { Package, Plus, Minus, Trash2 } from 'lucide-react';
import { collection, query, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, Timestamp, getDoc } from 'firebase/firestore';
import { db, appId } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export default function StockTab() {
  const { user } = useAuth();
  const [stockItems, setStockItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState({
    name: '',
    category: 'geral',
    qty: '',
    min: ''
  });

  useEffect(() => {
    const q = query(
      collection(db, `artifacts/${appId}/public/data/estoque`),
      orderBy('name')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = [];
      snapshot.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      setStockItems(items);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching stock:", error);
      toast.error("Erro ao buscar estoque.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSave = async () => {
    if (!user) return toast.error("Faça login.");
    if (!formData.name.trim()) return toast.error("Nome é obrigatório");
    if (formData.qty < 0) return toast.error("Quantidade inválida");

    try {
      await addDoc(collection(db, `artifacts/${appId}/public/data/estoque`), {
        name: formData.name,
        category: formData.category,
        qty: parseInt(formData.qty) || 0,
        min: parseInt(formData.min) || 0,
        createdAt: Timestamp.now()
      });
      
      setFormData({ name: '', category: 'geral', qty: '', min: '' });
      toast.success("Item adicionado ao estoque!");
    } catch (error) {
      console.error("Error saving stock:", error);
      toast.error("Erro ao salvar: " + error.message);
    }
  };

  const updateStock = async (id, change) => {
    try {
      const docRef = doc(db, `artifacts/${appId}/public/data/estoque`, id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const current = docSnap.data().qty || 0;
        const newQty = current + change;
        if (newQty < 0) return toast.error("Quantidade não pode ser negativa");
        
        await updateDoc(docRef, { qty: newQty });
      }
    } catch (error) {
      console.error("Error updating stock:", error);
      toast.error("Erro ao atualizar estoque.");
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir este item do estoque?")) return;
    try {
      await deleteDoc(doc(db, `artifacts/${appId}/public/data/estoque`, id));
      toast.success("Item excluído.");
    } catch (error) {
      console.error("Error deleting stock item:", error);
      toast.error("Erro ao excluir.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
       <div className="lg:col-span-4">
          <div className="card sticky top-6 border-t-4 border-cyan-500 p-6">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-gray-800">Novo Item</h2>
                <div className="text-xs font-semibold bg-cyan-50 text-cyan-600 px-2 py-1 rounded">Estoque</div>
             </div>
             <div className="space-y-4">
                <div>
                   <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Nome do Produto</label>
                   <input 
                    type="text" 
                    className="input-field" 
                    placeholder="Shampoo, Tinta..."
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Categoria</label>
                   <select 
                    className="input-field"
                    value={formData.category}
                    onChange={e => setFormData({...formData, category: e.target.value})}
                   >
                      <option value="geral">Geral</option>
                      <option value="tinta">Tintas</option>
                      <option value="shampoo">Shampoos</option>
                      <option value="acessorio">Acessórios</option>
                   </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                   <div>
                      <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Qtd Atual</label>
                      <input 
                        type="number" 
                        className="input-field" 
                        placeholder="0"
                        value={formData.qty}
                        onChange={e => setFormData({...formData, qty: e.target.value})}
                      />
                   </div>
                   <div>
                      <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">Mínimo</label>
                      <input 
                        type="number" 
                        className="input-field" 
                        placeholder="5"
                        value={formData.min}
                        onChange={e => setFormData({...formData, min: e.target.value})}
                      />
                   </div>
                </div>
                <button 
                  onClick={handleSave}
                  className="btn btn-primary w-full py-3.5 shadow-lg bg-gradient-to-r from-cyan-500 to-blue-500 border-none"
                >
                   Adicionar ao Estoque
                </button>
             </div>
          </div>
       </div>

       <div className="lg:col-span-8">
          <div className="card h-full p-6">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-gray-800">Controle de Estoque</h2>
                <span className="text-xs font-semibold text-gray-700 bg-amber-50 px-2 py-1 rounded-full border border-amber-100">{stockItems.length} itens</span>
             </div>
             
             <div className="space-y-3">
                {loading ? (
                   <div className="text-center py-8"><div className="loading-spinner border-gray-500 mx-auto"></div></div>
                ) : stockItems.length === 0 ? (
                   <div className="text-center text-gray-600 p-4">Estoque vazio.</div>
                ) : (
                  stockItems.map(item => {
                    const isLow = item.qty <= item.min;
                    return (
                      <div key={item.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex justify-between items-center">
                          <div className="flex items-center gap-3">
                              <div className={`p-2 rounded-lg ${isLow ? 'bg-red-50 text-red-500' : 'bg-cyan-50 text-cyan-600'}`}>
                                <Package className="w-5 h-5" />
                              </div>
                              <div>
                                  <h4 className="font-bold text-gray-800">{item.name}</h4>
                                  <span className="text-xs text-gray-600 uppercase tracking-wide">{item.category}</span>
                              </div>
                          </div>
                          
                          <div className="flex items-center gap-6">
                              <div className="text-right">
                                  <div className={`text-2xl font-bold ${isLow ? 'text-red-600' : 'text-gray-800'}`}>{item.qty}</div>
                                  <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${isLow ? 'bg-red-100 text-red-700 border-red-200' : 'bg-green-100 text-green-700 border-green-200'}`}>
                                    {isLow ? 'Baixo' : 'OK'}
                                  </span>
                              </div>
                              <div className="flex flex-col gap-1 ml-4 border-l pl-4 border-gray-100">
                                  <button onClick={() => updateStock(item.id, 1)} className="text-green-600 hover:bg-green-50 p-1 rounded transition-colors" title="Adicionar">
                                    <Plus className="w-4 h-4" />
                                  </button>
                                  <button onClick={() => updateStock(item.id, -1)} className="text-red-600 hover:bg-red-50 p-1 rounded transition-colors" title="Remover">
                                    <Minus className="w-4 h-4" />
                                  </button>
                                  <button onClick={() => handleDelete(item.id)} className="text-gray-500 hover:text-red-500 p-1 mt-1" title="Excluir Item">
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                              </div>
                          </div>
                      </div>
                    );
                  })
                )}
             </div>
          </div>
       </div>
    </div>
  );
}
