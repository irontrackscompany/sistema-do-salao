'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, googleProvider, db, appId } from '@/lib/firebase';
import { toast } from 'sonner';

const AuthContext = createContext({});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState({
    adminEmails: ["djmkbrasil@gmail.com"],
    cardRates: {
      'pix': 0, 
      'dinheiro': 0, 
      'debito': 0.0199, 
      'credito_1x': 0.0499, 
      'credito_2x': 0.0599
    }
  });

  // Fetch System Config
  const fetchConfig = async () => {
    try {
      // Use hardcoded path for now to bypass appId issues if necessary
      // Or ensure rules allow public read of config
      // Let's wrap in try-catch and just warn on permission error without breaking app
      
      let docRef = doc(db, `artifacts/${appId}/config/general`);
      let snap = await getDoc(docRef);

      if (!snap.exists()) {
        docRef = doc(db, `artifacts/${appId}/public/config`);
        snap = await getDoc(docRef);
      }

      if (snap.exists()) {
        const data = snap.data();
        setConfig(prev => ({
          ...prev,
          adminEmails: data.adminEmails || prev.adminEmails,
          cardRates: data.cardRates || prev.cardRates
        }));
        return data.adminEmails || ["djmkbrasil@gmail.com"];
      }
    } catch (error) {
      // PERMISSION_DENIED is expected if rules block reading config without auth
      // or if the collection structure doesn't match rules.
      // We just log a warning and use default config.
      if (error.code !== 'permission-denied') {
        console.warn("Config fetch warning (using defaults):", error.message);
      }
    }
    return ["djmkbrasil@gmail.com"];
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        setUser(currentUser);
        const admins = await fetchConfig();
        setIsAdmin(admins.includes(currentUser.email));
      } else {
        setUser(null);
        setIsAdmin(false);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      toast.success('Login realizado com sucesso!');
    } catch (error) {
      console.error("Login failed:", error);
      toast.error("Erro ao fazer login: " + error.message);
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
      toast.success('Logout realizado com sucesso!');
    } catch (error) {
      console.error("Logout failed:", error);
      toast.error("Erro ao sair");
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin, loading, config, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
