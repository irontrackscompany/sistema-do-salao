'use client';
import { useState, useEffect } from 'react';
import { Package, Plus, Minus, Trash2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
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
    const supabase = getSupabaseClient();
    if (!supabase) {
      setStockItems([]);
      setLoading(false);
      return () => {};
    }

    let cancelled = false;

    const load = async () => {
      try {
        const { data, error } = await supabase.from('estoque').select('*').order('name');
        if (error) throw error;
        if (!cancelled) setStockItems(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Error fetching stock:', error);
        if (!cancelled) toast.error('Erro ao buscar estoque.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    const channel = supabase
      .channel('estoque-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'estoque' },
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

  const handleSave = async () => {
    if (!user) return toast.error("Faça login.");
    if (!formData.name.trim()) return toast.error("Nome é obrigatório");
    if (formData.qty < 0) return toast.error("Quantidade inválida");

    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');

      const id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}_${Math.random().toString(16).slice(2)}`;

      const { error } = await supabase.from('estoque').insert({
        id,
        name: formData.name,
        category: formData.category,
        qty: parseInt(formData.qty, 10) || 0,
        min: parseInt(formData.min, 10) || 0,
        created_at: new Date().toISOString(),
      });

      if (error) throw error;
      
      setFormData({ name: '', category: 'geral', qty: '', min: '' });
      toast.success("Item adicionado ao estoque!");
    } catch (error) {
      console.error("Error saving stock:", error);
      toast.error("Erro ao salvar: " + error.message);
    }
  };

  const updateStock = async (id, change) => {
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const current = stockItems.find((x) => x.id === id)?.qty ?? 0;
      const newQty = Number(current) + Number(change);
      if (newQty < 0) return toast.error('Quantidade não pode ser negativa');
      const { error } = await supabase.from('estoque').update({ qty: newQty }).eq('id', id);
      if (error) throw error;
      setStockItems((prev) => prev.map((x) => (x.id === id ? { ...x, qty: newQty } : x)));
    } catch (error) {
      console.error("Error updating stock:", error);
      toast.error("Erro ao atualizar estoque.");
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir este item do estoque?")) return;
    try {
      const supabase = getSupabaseClient();
      if (!supabase) return toast.error('Supabase não configurado.');
      const { error } = await supabase.from('estoque').delete().eq('id', id);
      if (error) throw error;
      toast.success("Item excluído.");
    } catch (error) {
      console.error("Error deleting stock item:", error);
      toast.error("Erro ao excluir.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
       <div className="lg:col-span-4">
          <div className="card sticky top-6 border-t border-yellow-500/30 p-6 bg-[radial-gradient(800px_300px_at_0%_0%,var(--app-accent-glow),transparent_60%)]">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-[var(--app-fg)]">Novo Item</h2>
                <div className="text-xs font-semibold bg-yellow-500/10 text-yellow-200 px-2 py-1 rounded border border-yellow-500/20">Estoque</div>
             </div>
             <div className="space-y-4">
                <div>
                   <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Nome do Produto</label>
                   <input 
                    type="text" 
                    className="input-field" 
                    placeholder="Shampoo, Tinta..."
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Categoria</label>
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
                      <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Qtd Atual</label>
                      <input 
                        type="number" 
                        className="input-field" 
                        placeholder="0"
                        value={formData.qty}
                        onChange={e => setFormData({...formData, qty: e.target.value})}
                      />
                   </div>
                  <div>
                      <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Mínimo</label>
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
                  className="btn btn-primary w-full py-3.5"
                >
                   Adicionar ao Estoque
                </button>
             </div>
          </div>
       </div>

       <div className="lg:col-span-8">
          <div className="card h-full p-6">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-[var(--app-fg)]">Controle de Estoque</h2>
                <span className="text-xs text-[var(--app-text-muted)] bg-zinc-950/40 px-2 py-1 rounded-full border border-zinc-800">{stockItems.length} itens</span>
             </div>
             
             <div className="space-y-3">
                {loading ? (
                   <div className="text-center py-8"><div className="loading-spinner border-zinc-500 mx-auto"></div></div>
                ) : stockItems.length === 0 ? (
                   <div className="text-center text-[var(--app-text-subtle)] p-4">Estoque vazio.</div>
                ) : (
                  stockItems.map(item => {
                    const isLow = item.qty <= item.min;
                    return (
                      <div key={item.id} className="card-muted p-4 flex justify-between items-center">
                          <div className="flex items-center gap-3">
                              <div className={`p-2 rounded-lg border ${isLow ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20'}`}> 
                                <Package className="w-5 h-5" />
                              </div>
                              <div>
                                  <h4 className="font-bold text-[var(--app-fg)]">{item.name}</h4>
                                  <span className="text-xs text-[var(--app-text-muted)] uppercase tracking-wide">{item.category}</span>
                              </div>
                          </div>
                          
                          <div className="flex items-center gap-6">
                              <div className="text-right">
                                  <div className={`text-2xl font-bold ${isLow ? 'text-red-400' : 'text-zinc-100'}`}>{item.qty}</div>
                                  <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${isLow ? 'bg-red-500/10 text-red-300 border-red-500/20' : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'}`}> 
                                    {isLow ? 'Baixo' : 'OK'}
                                  </span>
                              </div>
                              <div className="flex flex-col gap-1 ml-4 border-l pl-4 border-zinc-800">
                                  <button onClick={() => updateStock(item.id, 1)} className="text-emerald-400 hover:bg-zinc-900/60 p-1 rounded transition-colors" title="Adicionar">
                                    <Plus className="w-4 h-4" />
                                  </button>
                                  <button onClick={() => updateStock(item.id, -1)} className="text-red-400 hover:bg-zinc-900/60 p-1 rounded transition-colors" title="Remover">
                                    <Minus className="w-4 h-4" />
                                  </button>
                                  <button onClick={() => handleDelete(item.id)} className="text-zinc-500 hover:text-red-400 p-1 mt-1" title="Excluir Item">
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
