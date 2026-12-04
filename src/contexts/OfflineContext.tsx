import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { openDB, IDBPDatabase } from 'idb';
import { OfflineSalePayload } from '../types/database';
import { supabase } from '../lib/supabase';

interface OfflineContextType {
  isOnline: boolean;
  pendingSales: OfflineSalePayload[];
  queueOfflineSale: (payload: Omit<OfflineSalePayload, 'sync_status' | 'created_at'>) => Promise<void>;
  syncPendingSales: () => Promise<{ synced: number; failed: number }>;
  removePendingSale: (clientTxId: string) => Promise<void>;
  syncing: boolean;
}

const OfflineContext = createContext<OfflineContextType | null>(null);

const DB_NAME = 'phonemanager_pro_offline';
const STORE_NAME = 'pending_sales';

async function getDB(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'client_tx_id' });
      }
    },
  });
}

export const OfflineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [pendingSales, setPendingSales] = useState<OfflineSalePayload[]>([]);
  const [syncing, setSyncing] = useState(false);

  const loadQueue = useCallback(async () => {
    const db = await getDB();
    const all = (await db.getAll(STORE_NAME)) as OfflineSalePayload[];
    setPendingSales(all.sort((a, b) => a.created_at.localeCompare(b.created_at)));
  }, []);

  useEffect(() => {
    loadQueue();
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadQueue]);

  const queueOfflineSale = async (payload: Omit<OfflineSalePayload, 'sync_status' | 'created_at'>) => {
    const db = await getDB();
    const record: OfflineSalePayload = {
      ...payload,
      created_at: new Date().toISOString(),
      sync_status: 'pending',
    };
    await db.put(STORE_NAME, record);
    await loadQueue();
  };

  const removePendingSale = async (clientTxId: string) => {
    const db = await getDB();
    await db.delete(STORE_NAME, clientTxId);
    await loadQueue();
  };

  const syncPendingSales = useCallback(async () => {
    if (!navigator.onLine || syncing) return { synced: 0, failed: 0 };
    setSyncing(true);
    let synced = 0;
    let failed = 0;

    try {
      const db = await getDB();
      const all = (await db.getAll(STORE_NAME)) as OfflineSalePayload[];

      for (const tx of all) {
        try {
          const { error } = await supabase.rpc('register_sale_atomic', {
            p_store_id: tx.store_id,
            p_customer_id: tx.customer_id,
            p_discount_amount: tx.discount_amount,
            p_tax_amount: tx.tax_amount,
            p_paid_amount: tx.paid_amount,
            p_payment_method: tx.payment_method,
            p_items: tx.items.map((i) => ({
              product_id: i.product_id,
              imei_record_id: i.imei_record_id || null,
              quantity: i.quantity,
              unit_price: i.unit_price,
              discount_amount: i.discount_amount,
            })),
            p_client_tx_id: tx.client_tx_id,
            p_is_offline_sync: true,
            p_notes: tx.notes || 'Synced from offline PWA queue',
          });

          if (error) {
            failed++;
            await db.put(STORE_NAME, { ...tx, sync_status: 'failed', error_message: error.message });
          } else {
            synced++;
            await db.delete(STORE_NAME, tx.client_tx_id);
          }
        } catch (err) {
          failed++;
          await db.put(STORE_NAME, { ...tx, sync_status: 'failed', error_message: (err as Error).message });
        }
      }
      await loadQueue();
    } finally {
      setSyncing(false);
    }

    return { synced, failed };
  }, [syncing, loadQueue]);

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (isOnline && pendingSales.some((s) => s.sync_status === 'pending')) {
      syncPendingSales();
    }
  }, [isOnline, pendingSales.length, syncPendingSales]);

  return (
    <OfflineContext.Provider value={{ isOnline, pendingSales, queueOfflineSale, syncPendingSales, removePendingSale, syncing }}>
      {children}
    </OfflineContext.Provider>
  );
};

export const useOffline = () => {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used within OfflineProvider');
  return ctx;
};
