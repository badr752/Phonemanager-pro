import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../contexts/I18nContext';
import { useStore } from '../contexts/StoreContext';

export const WarrantiesPage: React.FC = () => {
  const { t } = useI18n();
  const { activeStoreId } = useStore();
  const [warranties, setWarranties] = useState<Array<Record<string, unknown>>>([]);
  const [claimModal, setClaimModal] = useState<Record<string, unknown> | null>(null);
  const [repairStatus, setRepairStatus] = useState('pending_inspection');
  const [claimNotes, setClaimNotes] = useState('');

  const loadWarranties = useCallback(async () => {
    let q = supabase
      .from('warranties')
      .select('*, customer:customers(full_name, phone), product:products(name), imei:imei_records!imei_record_id(imei_1)')
      .order('expiration_date', { ascending: true });
    if (activeStoreId !== 'ALL') q = q.eq('store_id', activeStoreId);
    const { data } = await q;
    setWarranties((data as Array<Record<string, unknown>>) || []);
  }, [activeStoreId]);

  useEffect(() => {
    loadWarranties();
  }, [loadWarranties]);

  const handleUpdateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimModal) return;
    await supabase
      .from('warranties')
      .update({
        status: repairStatus === 'replaced' ? 'replaced' : 'claimed',
        repair_status: repairStatus,
        claim_notes: claimNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', claimModal.id);
    setClaimModal(null);
    loadWarranties();
  };

  const today = new Date().toISOString().slice(0, 10);
  const thirtyDays = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <ShieldCheck className="w-6 h-6 text-brand-600" />
        <span>{t('warranties')}</span>
      </h1>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">Warranty #</th>
              <th className="p-3 text-start">Customer</th>
              <th className="p-3 text-start">Product / IMEI</th>
              <th className="p-3 text-start">Period</th>
              <th className="p-3 text-start">Repair Status</th>
              <th className="p-3 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {warranties.map((w) => {
              const exp = String(w.expiration_date);
              const expiringSoon = exp >= today && exp <= thirtyDays;
              return (
                <tr key={String(w.id)}>
                  <td className="p-3 font-mono font-semibold">{String(w.warranty_number)}</td>
                  <td className="p-3">
                    <div>{(w.customer as { full_name?: string })?.full_name}</div>
                    <div className="text-xs text-slate-500">{(w.customer as { phone?: string })?.phone}</div>
                  </td>
                  <td className="p-3">
                    <div>{(w.product as { name?: string })?.name}</div>
                    <div className="text-xs font-mono text-slate-500">{(w.imei as { imei_1?: string })?.imei_1 || '-'}</div>
                  </td>
                  <td className="p-3 text-xs">
                    <div>{String(w.start_date)} → {exp}</div>
                    {expiringSoon && (
                      <span className="inline-flex items-center gap-1 text-amber-600 font-semibold mt-0.5">
                        <AlertCircle className="w-3 h-3" /> Expiring soon
                      </span>
                    )}
                  </td>
                  <td className="p-3 uppercase text-xs font-semibold">{String(w.repair_status || 'none')}</td>
                  <td className="p-3 text-end">
                    <button
                      onClick={() => {
                        setClaimModal(w);
                        setRepairStatus(String(w.repair_status || 'pending_inspection'));
                        setClaimNotes(String(w.claim_notes || ''));
                      }}
                      className="px-3 py-1 rounded-lg border dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Manage Claim
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {claimModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleUpdateClaim} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold">Warranty Claim — {String(claimModal.warranty_number)}</h3>
            <select value={repairStatus} onChange={(e) => setRepairStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="pending_inspection">Pending Inspection</option>
              <option value="in_repair">In Repair</option>
              <option value="repaired">Repaired</option>
              <option value="replaced">Replaced</option>
              <option value="rejected">Rejected</option>
            </select>
            <textarea rows={3} placeholder="Claim / Repair Notes" value={claimNotes} onChange={(e) => setClaimNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setClaimModal(null)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
