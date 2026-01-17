'use client';

import { useState, useEffect } from 'react';
import { Search, Loader2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { formatDateBR, parseDateBRToISO } from '@/lib/date';
import { toast } from 'sonner';

function normalizeBirthDate(value) {
  const iso = parseDateBRToISO(value);
  return iso || null;
}

export default function ClientsTab() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [editingId, setEditingId] = useState(null);

  const [birthInput, setBirthInput] = useState('');

  const maskDateInput = (raw) => {
    const s = String(raw ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDateBR(s, '');
    const digits = s.replace(/\D/g, '').slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };
  
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    birth: '',
    obs: ''
  });

  useEffect(() => {
    const next = formatDateBR(formData?.birth, '');
    setBirthInput((prev) => (prev === next ? prev : next));
  }, [formData?.birth]);

  async function loadClientsSupabase() {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      toast.error('Supabase não configurado para clientes.');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('clientes')
        .select('*')
        .order('name');

      if (error) {
        console.error('Error fetching clients from Supabase:', error);
        toast.error('Erro ao buscar clientes (Supabase).');
        setLoading(false);
        return;
      }

      setClients(Array.isArray(data) ? data : []);
      setLoading(false);
    } catch (error) {
      console.error('Unexpected error fetching clients from Supabase:', error);
      toast.error('Erro inesperado ao buscar clientes (Supabase).');
      setLoading(false);
    }
  }

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return () => {};
    }

    loadClientsSupabase();

    const channel = supabase
      .channel('clientes-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clientes' },
        () => loadClientsSupabase()
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
  }, []);

  const handleSave = async () => {
    if (!formData.name.trim()) return toast.error("Nome é obrigatório");

    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        toast.error('Supabase não configurado para clientes.');
        return;
      }

      const birthValue = normalizeBirthDate(formData.birth);

      if (editingId) {
        const { error } = await supabase
          .from('clientes')
          .update({
            name: formData.name,
            phone: formData.phone,
            birth: birthValue,
            obs: formData.obs,
          })
          .eq('id', editingId);

        if (error) throw error;
        toast.success('Cliente atualizado!');
        setEditingId(null);
      } else {
        const supabaseId =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}_${Math.random().toString(16).slice(2)}`;

        const { error } = await supabase.from('clientes').insert({
          id: supabaseId,
          name: formData.name,
          phone: formData.phone,
          birth: birthValue,
          obs: formData.obs,
          created_at: new Date().toISOString(),
        });

        if (error) throw error;
        toast.success('Cliente salvo!');
      }

      setFormData({ name: '', phone: '', birth: '', obs: '' });
    } catch (error) {
      console.error('Error saving client:', error);
      const message =
        (error && typeof error === 'object' && 'message' in error && error.message) ||
        error?.error_description ||
        error?.hint ||
        (typeof error === 'string' ? error : '') ||
        (error ? JSON.stringify(error) : '');
      toast.error('Erro ao salvar: ' + (message || 'Erro desconhecido'));
    }
  };

  const handleEdit = (client) => {
    setEditingId(client.id);
    setFormData({
      name: client.name || '',
      phone: client.phone || '',
      birth: client.birth || '',
      obs: client.obs || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir cliente?")) return;
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        toast.error('Supabase não configurado para clientes.');
        return;
      }

      const { error } = await supabase.from('clientes').delete().eq('id', id);
      if (error) throw error;

      toast.success('Cliente excluído.');
    } catch (error) {
      console.error('Error deleting client:', error);
      toast.error('Erro ao excluir: ' + (error?.message || 'Erro desconhecido'));
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setFormData({ name: '', phone: '', birth: '', obs: '' });
  };

  const filteredClients = clients.filter(c => 
    (c?.name ?? '').toLowerCase().includes((filter ?? '').toLowerCase())
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
       <div className="lg:col-span-4">
          <div className="card sticky top-6 border-t border-yellow-500/30 p-6 bg-[radial-gradient(800px_300px_at_0%_0%,var(--app-accent-glow),transparent_60%)]">
             <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-[var(--app-fg)]">
                  {editingId ? 'Editar Cliente' : 'Novo Cliente'}
                </h2>
                <div className="text-xs font-semibold bg-yellow-500/10 text-yellow-200 px-2 py-1 rounded border border-yellow-500/20">Cadastro</div>
             </div>
             <div className="space-y-4">
                <div>
                   <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Nome Completo</label>
                   <input 
                    type="text" 
                    className="input-field" 
                    placeholder="Nome da cliente"
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">WhatsApp</label>
                   <input 
                    type="tel" 
                    className="input-field" 
                    placeholder="(41) 99999-9999"
                    value={formData.phone}
                    onChange={e => setFormData({...formData, phone: e.target.value})}
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Data Nascimento</label>
                   <input 
                    type="text" 
                    className="input-field"
                    placeholder="DD-MM-AAAA"
                    inputMode="numeric"
                    value={birthInput || ''}
                    onChange={(e) => {
                      const masked = maskDateInput(e.target.value);
                      setBirthInput(masked);
                      const iso = parseDateBRToISO(masked);
                      if (iso) setFormData((prev) => ({ ...(prev || {}), birth: iso }));
                      if (!masked) setFormData((prev) => ({ ...(prev || {}), birth: '' }));
                    }}
                   />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-[var(--app-text-muted)] uppercase tracking-wider mb-1">Observações Técnicas</label>
                   <textarea 
                    className="input-field h-20" 
                    placeholder="Tintura, alergias..."
                    value={formData.obs}
                    onChange={e => setFormData({...formData, obs: e.target.value})}
                   ></textarea>
                </div>
                
                <div className="flex gap-2">
                  <button 
                    onClick={handleSave}
                    className="btn btn-primary flex-grow py-3.5 text-base"
                  >
                     {editingId ? 'Salvar Alterações' : 'Cadastrar Cliente'}
                  </button>
                  {editingId && (
                    <button 
                      onClick={handleCancel}
                      className="btn btn-secondary px-4"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
             </div>
          </div>
       </div>

       <div className="lg:col-span-8">
          <div className="card h-full p-6">
             <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
                <h2 className="text-lg font-bold text-[var(--app-fg)]">Base de Clientes ({clients.length})</h2>
                <div className="relative w-full sm:w-64">
                   <input 
                    type="text" 
                    className="input-field pl-8 py-2" 
                    placeholder="Buscar cliente..."
                    value={filter}
                    onChange={e => setFilter(e.target.value)}
                   />
                   <Search className="w-4 h-4 absolute left-2.5 top-3 text-[var(--app-text-subtle)]" />
                </div>
             </div>
             <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-sm text-left">
                   <thead className="bg-zinc-950/40 text-[var(--app-text-muted)] uppercase font-semibold text-xs">
                      <tr>
                         <th className="p-4">Nome</th>
                         <th className="p-4 hidden sm:table-cell">Contato</th>
                         <th className="p-4 hidden sm:table-cell">Obs</th>
                         <th className="p-4 text-center">Ações</th>
                      </tr>
                   </thead>
                   <tbody className="divide-y divide-zinc-800">
                      {loading ? (
                        <tr><td colSpan="4" className="p-8 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-yellow-500" /></td></tr>
                      ) : filteredClients.length === 0 ? (
                        <tr><td colSpan="4" className="p-4 text-center text-[var(--app-text-subtle)]">Nenhum cliente encontrado.</td></tr>
                      ) : (
                        filteredClients.map(client => (
                          <tr key={client.id} className="hover:bg-zinc-950/30 transition-colors">
                             <td className="p-4 font-medium text-[var(--app-fg)]">{client.name}</td>
                             <td className="p-4 hidden sm:table-cell text-[var(--app-text-muted)]">
                                {client.phone ? (
                                  <a 
                                    href={`https://wa.me/55${client.phone.replace(/\D/g,'')}`} 
                                    target="_blank" 
                                    className="text-emerald-400 hover:text-emerald-300 hover:underline flex items-center"
                                  >
                                    <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 24 24"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.506-.669-.516-.173-.009-.371-.009-.57-.009-.198 0-.52.074-.792.372-.272.297-1.04 1.017-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>
                                    {client.phone}
                                  </a>
                                ) : '-'}
                             </td>
                             <td className="p-4 hidden sm:table-cell text-sm text-[var(--app-text-muted)] max-w-xs truncate">{client.obs || '-'}</td>
                             <td className="p-4 text-center">
                                <button onClick={() => handleEdit(client)} className="btn btn-ghost p-2 text-[var(--app-text-muted)] hover:text-yellow-500 hover:bg-yellow-500/10 mr-1" title="Editar">✏️</button>
                                <button onClick={() => handleDelete(client.id)} className="btn btn-ghost p-2 text-[var(--app-text-muted)] hover:text-red-400 hover:bg-red-500/10" title="Excluir">🗑️</button>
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
