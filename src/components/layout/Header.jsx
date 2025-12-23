'use client';
import { useState, useEffect } from 'react';
import { Calendar, FileText, Users, Package, BarChart3, Wallet, LogIn, LogOut, Image as ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { useAuth } from '@/contexts/AuthContext';

export default function Header({ currentTab, setCurrentTab }) {
  const { user, isAdmin, login, logout } = useAuth();
  const [imageError, setImageError] = useState(false);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const allTabs = [
    { id: 'agenda', label: 'Agenda', icon: Calendar },
    { id: 'fichas', label: 'Fichas', icon: FileText },
    { id: 'clientes', label: 'Clientes', icon: Users },
    { id: 'estoque', label: 'Estoque', icon: Package },
    { id: 'fluxo', label: 'Fluxo', icon: BarChart3, adminOnly: true },
    { id: 'fechamento', label: 'Fechamento', icon: Wallet, adminOnly: true },
  ];

  const tabs = allTabs.filter(tab => !tab.adminOnly || (mounted && isAdmin));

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
              onClick={() => setCurrentTab(tab.id)}
              className={`flex items-center whitespace-nowrap px-4 py-2 rounded-full text-xs md:text-sm font-medium transition-colors ${isActive ? 'bg-indigo-100 text-indigo-700 shadow-sm' : 'text-gray-600 hover:bg-gray-100'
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
              <img
                src={user.photoURL}
                alt={user.displayName}
                className="w-10 h-10 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-105 transition-transform"
                title={user.displayName}
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-lg border-2 border-white shadow-md cursor-pointer">
                {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
              </div>
            )}
            <button
              onClick={logout}
              className="text-gray-400 hover:text-gray-600 transition-colors p-1"
              title="Sair"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </>
        ) : (
          <button
            onClick={login}
            className="text-sm bg-indigo-600 text-white px-4 py-2 rounded-lg shadow hover:bg-indigo-700 font-medium flex items-center transition-colors"
          >
            <LogIn className="w-4 h-4 mr-2" />
            Login
          </button>
        )}
      </div>
    </div>
  );
}
