'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/layout/Header';
import AgendaTab from '@/components/dashboard/AgendaTab';
import FichasTab from '@/components/dashboard/FichasTab';
import ClientsTab from '@/components/dashboard/ClientsTab';
import StockTab from '@/components/dashboard/StockTab';
import FinanceTab from '@/components/dashboard/FinanceTab';
import ClosingTab from '@/components/dashboard/ClosingTab';

export default function Home() {
  const [currentTab, setCurrentTab] = useState('agenda');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('currentTab');
      if (saved) setCurrentTab(saved);
    }
  }, []);
  const { user, isAdmin, loading } = useAuth();

  // Redirect if not admin and trying to access admin tabs
  useEffect(() => {
    if (!loading && !isAdmin && ['fluxo', 'fechamento'].includes(currentTab)) {
      setCurrentTab('agenda');
      if (typeof window !== 'undefined') {
        localStorage.setItem('currentTab', 'agenda');
      }
    }
  }, [isAdmin, currentTab, loading]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('currentTab', currentTab);
    }
  }, [currentTab]);

  const renderTab = () => {
    if (loading) {
      return <div className="flex justify-center items-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>;
    }

    if (!isAdmin && ['fluxo', 'fechamento'].includes(currentTab)) {
      return <AgendaTab />;
    }

    // We don't need to pass props anymore, components will consume context
    // BUT for now I will keep passing them until I refactor children to use context
    // Actually, I should refactor children NOW. 
    // Let's pass them for compatibility if I miss one, but the goal is to remove them.
    // I will remove them from here and update children in next steps.

    switch (currentTab) {
      case 'agenda': return <AgendaTab />;
      case 'fichas': return <FichasTab />;
      case 'clientes': return <ClientsTab />;
      case 'estoque': return <StockTab />;
      case 'fluxo': return <FinanceTab />;
      case 'fechamento': return <ClosingTab />;
      default: return <AgendaTab />;
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <Header
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
      />

      <div className="mt-6 animate-in fade-in zoom-in duration-300">
        {renderTab()}
      </div>
    </div>
  );
}
