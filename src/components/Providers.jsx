'use client';

import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { Toaster } from 'sonner';

function AppToaster() {
  const { isDark } = useTheme();

  return (
    <Toaster
      position="top-right"
      theme={isDark ? 'dark' : 'light'}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            'group !border !border-[var(--app-border)] !bg-[var(--app-card-bg)] !text-[var(--app-fg)] !shadow-lg !shadow-black/40 !backdrop-blur-md',
          description: '!text-[var(--app-text-muted)]',
          actionButton: '!bg-yellow-500 !text-zinc-950',
          cancelButton: '!bg-zinc-900 !text-zinc-200',
          closeButton:
            '!bg-transparent !text-[var(--app-text-muted)] hover:!bg-[var(--app-surface-2)]',
          error: '!border-red-500/25 !bg-red-500/10',
          success: '!border-emerald-500/25 !bg-emerald-500/10',
          warning: '!border-yellow-500/25 !bg-yellow-500/10',
          info: '!border-sky-500/25 !bg-sky-500/10',
          loading: '!border-[var(--app-border)] !bg-[var(--app-card-bg)]',
        },
      }}
    />
  );
}

export function Providers({ children }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        {children}
        <AppToaster />
      </AuthProvider>
    </ThemeProvider>
  );
}
