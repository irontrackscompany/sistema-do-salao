'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Header, { ALL_TABS } from '@/components/layout/Header';
import AgendaTab from '@/components/dashboard/AgendaTab';
import FichasTab from '@/components/dashboard/FichasTab';
import ClientsTab from '@/components/dashboard/ClientsTab';
import StockTab from '@/components/dashboard/StockTab';
import FinanceTab from '@/components/dashboard/FinanceTab';
import ClosingTab from '@/components/dashboard/ClosingTab';

export default function SistemaPage() {
  const [currentTab, setCurrentTab] = useState('agenda');
  const { user, isAdmin, loading } = useAuth();
  const router = useRouter();

  const activeTab = ALL_TABS.find(tab => tab.id === currentTab);
  const ActiveIcon = activeTab?.icon || null;

  useEffect(() => {
    if (loading) return;
    if (!user) {
      try {
        router.replace('/');
      } catch {}
    }
  }, [loading, router, user]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('currentTab');
      if (saved) setCurrentTab(saved);
    }
  }, []);

  useEffect(() => {
    if (!loading && !isAdmin && ['fluxo', 'fechamento'].includes(currentTab)) {
      setCurrentTab('agenda');
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('currentTab', 'agenda');
      }
    }
  }, [isAdmin, currentTab, loading]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('currentTab', currentTab);
    }
  }, [currentTab]);

  const renderTab = () => {
    if (loading) {
      return (
        <div className="flex justify-center items-center h-64">
          <div className="loading-spinner border-yellow-500/40" />
        </div>
      );
    }

    if (!user) {
      return (
        <div className="flex justify-center items-center h-64">
          <div className="loading-spinner border-yellow-500/40" />
        </div>
      );
    }

    if (!isAdmin && ['fluxo', 'fechamento'].includes(currentTab)) {
      return <AgendaTab />;
    }

    switch (currentTab) {
      case 'agenda':
        return <AgendaTab />;
      case 'fichas':
        return <FichasTab />;
      case 'clientes':
        return <ClientsTab />;
      case 'estoque':
        return <StockTab />;
      case 'fluxo':
        return <FinanceTab />;
      case 'fechamento':
        return <ClosingTab />;
      default:
        return <AgendaTab />;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <Header currentTab={currentTab} setCurrentTab={setCurrentTab} isLoading={loading} />
      {activeTab && (
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {ActiveIcon && (
              <div className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--app-surface-2)] border border-[var(--app-border)] text-[var(--app-fg)]">
                <ActiveIcon className="w-4 h-4" />
              </div>
            )}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--app-muted)]">
                {activeTab.label}
              </div>
              {activeTab.description && (
                <p className="text-xs text-[var(--app-text-muted)]">
                  {activeTab.description}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="mt-6 animate-in fade-in zoom-in duration-300">{renderTab()}</div>
    </div>
  );
}
