'use client';
import { useState, useEffect } from 'react';
import { Plus, Calendar as CalendarIcon, Clock, User, Scissors, X, Trash2, Edit } from 'lucide-react';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, Timestamp } from 'firebase/firestore';
import { db, appId } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export default function AgendaTab() {
  const { user } = useAuth();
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
  const [currentAgendaTab, setCurrentAgendaTab] = useState('todas');

  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    setFormData(prev => ({ ...prev, date: today }));
    setFilterDate(today);
  }, []);

  // Fetch Agenda Items
  useEffect(() => {
    if (!filterDate) return;

    setLoading(true);
    const q = query(
      collection(db, `artifacts/${appId}/public/data/agenda`),
      where('date', '==', filterDate)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = [];
      snapshot.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      items.sort((a, b) => a.time.localeCompare(b.time));
      setAgendaItems(items);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching agenda:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [filterDate]);

  const addService = () => {
    if (serviceInput.trim()) {
      setFormData(prev => ({ ...prev, services: [...prev.services, serviceInput] }));
      setServiceInput('');
    }
  };

  const removeService = (index) => {
    setFormData(prev => ({ ...prev, services: prev.services.filter((_, i) => i !== index) }));
  };

  const handleSave = async () => {
    if (!user) return toast.error("Faça login para agendar.");
    if (!formData.date || !formData.time || !formData.prof || !formData.client) {
      return toast.error("Preencha Data, Hora, Profissional e Cliente");
    }
    if (formData.services.length === 0) return toast.error("Adicione pelo menos um serviço");

    try {
      const collectionRef = collection(db, `artifacts/${appId}/public/data/agenda`);
      
      const payload = {
        ...formData,
        status: 'agendado',
        updatedAt: Timestamp.now()
      };

      if (editingId) {
        await updateDoc(doc(db, `artifacts/${appId}/public/data/agenda`, editingId), payload);
        toast.success("Agendamento atualizado!");
        setEditingId(null);
      } else {
        await addDoc(collectionRef, {
          ...payload,
          createdBy: user.uid,
          createdAt: Timestamp.now()
        });
        toast.success("Agendado com sucesso!");
      }
      
      setFormData(prev => ({ 
        ...prev, 
        time: '', 
        client: '', 
        services: [], 
        obs: '' 
      }));
    } catch (error) {
      console.error("Error saving agenda:", error);
      alert("Erro ao salvar: " + error.message);
    }
  };

  const handleEdit = (item) => {
    setEditingId(item.id);
    setFormData({
      date: item.date,
      time: item.time,
      prof: item.prof,
      client: item.client,
      services: item.services || (item.service ? [item.service] : []),
      obs: item.obs || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!confirm("Excluir agendamento?")) return;
    try {
      await deleteDoc(doc(db, `artifacts/${appId}/public/data/agenda`, id));
    } catch (error) {
      console.error("Error deleting agenda item:", error);
      alert("Erro ao excluir: " + error.message);
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setFormData(prev => ({ 
      ...prev, 
      time: '', 
      client: '', 
      services: [], 
      obs: '' 
    }));
  };

  // Derived State for Tabs
  const collaborators = [...new Set(agendaItems.map(item => item.prof))].sort();
  const filteredItems = currentAgendaTab === 'todas' 
    ? agendaItems 
    : agendaItems.filter(item => item.prof === currentAgendaTab);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Column: Form */}
      <div className="lg:col-span-4 space-y-6">
        <div className="card sticky top-6 border-t-4 border-yellow-500 p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-gray-800">
              {editingId ? 'Editar Agendamento' : 'Novo Agendamento'}
            </h2>
            <div className="text-xs font-semibold bg-yellow-50 text-yellow-600 px-2 py-1 rounded">Agenda</div>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Dia</label>
              <div className="relative">
                <input 
                  type="date" 
                  className="input-field pl-8" 
                  value={formData.date}
                  onChange={e => setFormData({...formData, date: e.target.value})}
                />
                <CalendarIcon className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-400" />
              </div>
            </div>
            
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Hora</label>
              <div className="relative">
                <input 
                  type="time" 
                  className="input-field pl-8" 
                  value={formData.time}
                  onChange={e => setFormData({...formData, time: e.target.value})}
                />
                <Clock className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-400" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Profissional</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="Colaboradora"
                  value={formData.prof}
                  onChange={e => setFormData({...formData, prof: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Cliente</label>
                <div className="relative">
                  <input 
                    type="text" 
                    className="input-field pl-8" 
                    placeholder="Nome da Cliente"
                    value={formData.client}
                    onChange={e => setFormData({...formData, client: e.target.value})}
                  />
                  <User className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-400" />
                </div>
              </div>
            </div>

            <div className="border-t border-gray-100 my-4 pt-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Serviços</label>
              
              <div className="space-y-2 mb-3">
                {formData.services.map((svc, i) => (
                  <div key={i} className="flex gap-2 items-center animate-in fade-in bg-yellow-50 p-2 rounded border border-yellow-200">
                    <Scissors className="w-4 h-4 text-yellow-600" />
                    <span className="flex-grow text-sm">{svc}</span>
                    <button onClick={() => removeService(i)} className="text-gray-400 hover:text-red-500 p-1">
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
                <button onClick={addService} className="btn bg-gray-100 hover:bg-gray-200 text-gray-600 p-2 rounded-lg">
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Observações</label>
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
                className={`btn btn-primary flex-grow py-4 shadow-lg active:scale-95 text-base border-none text-white ${editingId ? 'bg-gradient-to-r from-blue-500 to-indigo-500' : 'bg-gradient-to-r from-yellow-500 to-orange-500'}`}
              >
                {editingId ? 'Salvar Alterações' : 'Agendar Horário'}
              </button>
              {editingId && (
                <button 
                  onClick={handleCancel}
                  className="btn bg-gray-200 text-gray-700 w-full py-2"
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
        <div className="flex flex-col sm:flex-row justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-gray-100 gap-4">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-gray-500" />
            <span className="font-bold text-gray-700">Visualizar Dia:</span>
          </div>
          <input 
            type="date" 
            className="input-field w-full sm:w-auto"
            value={filterDate}
            onChange={e => setFilterDate(e.target.value)}
          />
        </div>

        {/* Tabs */}
        <div className="flex overflow-x-auto gap-1 border-b border-gray-200 pb-px">
          <button 
            onClick={() => setCurrentAgendaTab('todas')}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors whitespace-nowrap ${currentAgendaTab === 'todas' ? 'bg-white border-x border-t border-gray-200 text-indigo-600' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}
          >
            📋 Todas
          </button>
          {collaborators.map(collab => (
            <button 
              key={collab}
              onClick={() => setCurrentAgendaTab(collab)}
              className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors whitespace-nowrap ${currentAgendaTab === collab ? 'bg-white border-x border-t border-gray-200 text-indigo-600' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}
            >
              👤 {collab} <span className="ml-1 opacity-60">({agendaItems.filter(i => i.prof === collab).length})</span>
            </button>
          ))}
        </div>

        {/* List Items */}
        <div className="space-y-3 min-h-[300px]">
          {loading ? (
             <div className="text-center py-12"><div className="loading-spinner border-gray-400 mx-auto"></div></div>
          ) : filteredItems.length === 0 ? (
             <div className="text-center py-16 text-gray-400 flex flex-col items-center">
                <CalendarIcon className="w-12 h-12 mb-3 opacity-20" />
                <p>Nenhum agendamento para este dia.</p>
             </div>
          ) : (
            filteredItems.map(item => (
              <div key={item.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col sm:flex-row gap-4 hover:shadow-md transition-shadow relative group">
                <div className="flex flex-col items-center justify-center bg-indigo-50 text-indigo-700 rounded-lg p-3 min-w-[80px]">
                  <span className="text-xl font-bold">{item.time}</span>
                  <span className="text-xs uppercase font-bold tracking-wider">Horário</span>
                </div>
                
                <div className="flex-grow space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-bold text-gray-800 text-lg">{item.client}</h3>
                      <div className="flex items-center gap-2 text-sm text-gray-500">
                        <span className="bg-gray-100 px-2 py-0.5 rounded text-xs font-medium">Prof: {item.prof}</span>
                        {item.obs && <span className="text-amber-600 bg-amber-50 px-2 py-0.5 rounded text-xs">Obs: {item.obs}</span>}
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    {item.services?.map((svc, i) => (
                      <span key={i} className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded border border-indigo-100 font-medium">
                        {svc}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex sm:flex-col gap-2 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                   <button onClick={() => handleEdit(item)} className="p-2 text-gray-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition-colors" title="Editar">
                      <Edit className="w-4 h-4" />
                   </button>
                   <button onClick={() => handleDelete(item.id)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="Excluir">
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
