'use client';
import { useState, useEffect } from 'react';
import { Calendar, FileText, Users, Package, BarChart3, Wallet, LogIn, LogOut, Image as ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';

const passthroughImageLoader = ({ src }) => src;

export const ALL_TABS_LIGHT = [
  { id: 'agenda', label: 'Agenda', icon: Calendar, description: 'Visualizar e criar agendamentos do dia' },
  { id: 'fichas', label: 'Fichas', icon: FileText, description: 'Histórico detalhado de atendimentos por cliente' },
  { id: 'clientes', label: 'Clientes', icon: Users, description: 'Cadastro e gestão de clientes' },
  { id: 'estoque', label: 'Estoque', icon: Package, description: 'Controle de produtos e insumos em estoque' },
  { id: 'fluxo', label: 'Fluxo', icon: BarChart3, description: 'Movimentações diárias de caixa e entradas', adminOnly: true },
  { id: 'fechamento', label: 'Fechamento', icon: Wallet, description: 'Resumo consolidado para fechamento do período', adminOnly: true },
];

export default function Header({ currentTab, setCurrentTab, isLoading }) {
  const { user, isAdmin, login, logout } = useAuth();
  const [imageError, setImageError] = useState(false);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const tabs = ALL_TABS_LIGHT.filter(tab => !tab.adminOnly || (mounted && isAdmin));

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
            <div className="flex flex-col items-center justify-center text-gray-400 bg-gray-50 rounded-lg border border-gray-100 w-full h-full">
              <ImageIcon className="w-6 h-6 mb-1 opacity-50" />
              <span className="text-[8px] uppercase tracking-wider font-semibold">Sem Logo</span>
            </div>
          )}
        </div>
        <div className="text-left">
          <h1 className="text-xl md:text-2xl font-bold text-gray-800 tracking-tight leading-tight sr-only">Espaço Fran Kokott</h1>
          <p className="text-[10px] md:text-xs text-gray-500 font-medium uppercase tracking-wide">Sistema de Gestão Integrado</p>
        </div>
      </div>

      <div className="bg-white p-1 rounded-full shadow-sm border border-gray-100 flex overflow-x-auto max-w-full scrollbar-hide shrink-0 min-w-0 relative z-50">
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
              className={`flex items-center whitespace-nowrap px-4 py-2 rounded-full text-xs md:text-sm font-medium transition-colors ${
                isActive
                  ? tab.id === 'fechamento'
                    ? 'bg-amber-100 text-amber-800 shadow-sm'
                    : 'bg-indigo-100 text-indigo-700 shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon className="w-4 h-4 mr-2" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-4">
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
                className="w-10 h-10 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-105 transition-transform"
                title={user.displayName || ''}
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-lg border-2 border-white shadow-md cursor-pointer">
                {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              disabled={!!isLoading}
              className={`text-gray-400 hover:text-gray-600 transition-colors p-1 ${isLoading ? 'opacity-60 cursor-default' : ''}`}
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
            className={`text-sm bg-indigo-600 text-white px-4 py-2 rounded-lg shadow hover:bg-indigo-700 font-medium flex items-center transition-colors ${isLoading ? 'opacity-60 cursor-default' : ''}`}
          >
            <LogIn className="w-4 h-4 mr-2" />
            Login
          </button>
        )}
      </div>
    </div>
  );
}
