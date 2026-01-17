'use client';
import { useState, useEffect } from 'react';
import { Calendar, FileText, Users, Package, BarChart3, Wallet, LogIn, LogOut, Image as ImageIcon, Sun, Moon } from 'lucide-react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';

const passthroughImageLoader = ({ src }) => src;

export const ALL_TABS = [
  { id: 'agenda', label: 'Agenda', icon: Calendar, description: 'Visualizar e criar agendamentos do dia' },
  { id: 'fichas', label: 'Fichas', icon: FileText, description: 'Histórico detalhado de atendimentos por cliente' },
  { id: 'clientes', label: 'Clientes', icon: Users, description: 'Cadastro e gestão de clientes' },
  { id: 'estoque', label: 'Estoque', icon: Package, description: 'Controle de produtos e insumos em estoque' },
  { id: 'fluxo', label: 'Fluxo', icon: BarChart3, description: 'Movimentações diárias de caixa e entradas' , adminOnly: true },
  { id: 'fechamento', label: 'Fechamento', icon: Wallet, description: 'Resumo consolidado para fechamento do período', adminOnly: true },
];

export default function Header({ currentTab, setCurrentTab, isLoading }) {
  const { user, isAdmin, login, logout } = useAuth();
  const { isDark, mounted: themeMounted, toggleTheme } = useTheme();
  const [imageError, setImageError] = useState(false);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const tabs = ALL_TABS.filter(tab => !tab.adminOnly || (mounted && isAdmin));

  return (
    <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4 pt-2">
      <div className="flex items-center gap-3 md:gap-4 w-full md:w-auto">
        <div className="relative w-44 h-18 md:w-64 md:h-28 shrink-0 flex items-center justify-center">
          {!imageError ? (
            <Image
              src="/logo.png"
              alt="Espaço Fran Kokott"
              fill
              className="object-contain"
              priority
              onError={() => setImageError(true)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center rounded-lg border w-full h-full text-[var(--app-muted)] bg-[var(--app-card-muted-bg)] border-[var(--app-border)]">
              <ImageIcon className="w-6 h-6 mb-1 opacity-50" />
              <span className="text-[8px] uppercase tracking-wider font-semibold">Sem Logo</span>
            </div>
          )}
        </div>
        <div className="text-left">
          <h1 className="text-xl md:text-2xl font-bold text-zinc-100 tracking-tight leading-tight sr-only">Espaço Fran Kokott</h1>
          <p className="text-[10px] md:text-xs font-medium uppercase tracking-wide text-[var(--app-muted)]">Sistema de Gestão Integrado</p>
        </div>
      </div>

      <div className="p-1 rounded-full shadow-lg shadow-black/20 border flex overflow-x-auto max-w-full scrollbar-hide shrink-0 min-w-0 relative z-50 bg-[var(--app-surface-2)] border-[var(--app-border)]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (isLoading) return;
                setCurrentTab(tab.id);
              }}
              disabled={!!isLoading}
              title={tab.description || tab.label}
              className={`nav-pill whitespace-nowrap ${isActive ? 'active' : ''} ${isLoading ? 'opacity-60 cursor-default' : ''}`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="btn btn-ghost px-3"
          title={themeMounted ? (isDark ? 'Ativar modo claro' : 'Ativar modo escuro') : 'Alternar tema'}
          aria-label="Alternar tema"
        >
          {themeMounted && isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span className="hidden md:inline">Tema</span>
        </button>
        {user ? (
          <>
            {user.photoURL ? (
              <Image
                loader={passthroughImageLoader}
                unoptimized
                src={user.photoURL}
                alt={user.displayName || 'Usuário'}
                width={40}
                height={40}
                className="w-10 h-10 rounded-full ring-2 ring-yellow-500/30 shadow-lg shadow-black/30 cursor-pointer hover:scale-105 transition-transform"
                title={user.displayName || ''}
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-yellow-500/10 flex items-center justify-center text-yellow-500 font-bold text-lg ring-2 ring-yellow-500/30 shadow-lg shadow-black/30 cursor-pointer">
                {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              disabled={!!isLoading}
              className={`transition-colors p-1 text-[var(--app-muted)] hover:text-[var(--app-fg)] ${isLoading ? 'opacity-60 cursor-default' : ''}`}
              title="Sair"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={login}
            disabled={!!isLoading}
            className={`btn btn-primary ${isLoading ? 'opacity-60 cursor-default' : ''}`}
          >
            <LogIn className="w-4 h-4" />
            Login
          </button>
        )}
      </div>
    </div>
  );
}
