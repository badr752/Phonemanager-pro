import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { Store } from '../types/database';

interface StoreContextType {
  activeStoreId: string | 'ALL';
  setActiveStoreId: (id: string | 'ALL') => void;
  activeStore: Store | null;
}

const StoreContext = createContext<StoreContextType | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { stores, isSuperAdmin } = useAuth();
  const [activeStoreId, setActiveStoreId] = useState<string | 'ALL'>('ALL');

  useEffect(() => {
    if (!stores.length) return;
    if (!isSuperAdmin && activeStoreId === 'ALL') {
      setActiveStoreId(stores[0].id);
    } else if (activeStoreId !== 'ALL' && !stores.some((s) => s.id === activeStoreId)) {
      setActiveStoreId(isSuperAdmin ? 'ALL' : stores[0].id);
    }
  }, [stores, isSuperAdmin, activeStoreId]);

  const activeStore = activeStoreId === 'ALL' ? null : stores.find((s) => s.id === activeStoreId) || null;

  return (
    <StoreContext.Provider value={{ activeStoreId, setActiveStoreId, activeStore }}>
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
};
