import React, { useEffect, useState, useCallback } from 'react';
import { Plus, KeyRound, Building2, UserCheck, UserX } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { Employee, RoleCode, Store } from '../types/database';

export const EmployeesPage: React.FC = () => {
  const { isSuperAdmin, refreshAuth } = useAuth();
  const { t } = useI18n();
  const [stores, setStores] = useState<Store[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  // Store modal
  const [storeModal, setStoreModal] = useState(false);
  const [storeForm, setStoreForm] = useState({ code: '', name: '', address: '', city: 'Fes', phone: '' });

  // Employee modal
  const [empModal, setEmpModal] = useState(false);
  const [empForm, setEmpForm] = useState({ full_name: '', email: '', password: '', role_code: 'cashier' as RoleCode, store_id: '' });

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<{ id: string; name: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadData = useCallback(async () => {
    const [{ data: st }, { data: emp }] = await Promise.all([
      supabase.from('stores').select('*').order('name'),
      supabase.from('employees').select('*, profile:profiles(*), store:stores(*)').order('created_at', { ascending: false }),
    ]);
    setStores((st as Store[]) || []);
    setEmployees((emp as Employee[]) || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from('stores').insert(storeForm);
    if (error) setMsg(error.message);
    else {
      setStoreModal(false);
      setStoreForm({ code: '', name: '', address: '', city: 'Fes', phone: '' });
      await loadData();
      await refreshAuth();
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const { data, error } = await supabase.functions.invoke('admin-reset-password', {
      body: {
        action: 'create_employee',
        email: empForm.email,
        new_password: empForm.password,
        full_name: empForm.full_name,
        role_code: empForm.role_code,
        store_id: empForm.store_id,
      },
    });
    if (error || data?.error) setMsg(error?.message || data?.error);
    else {
      setMsg(`Employee ${empForm.full_name} created.`);
      setEmpModal(false);
      loadData();
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    const { data, error } = await supabase.functions.invoke('admin-reset-password', {
      body: { action: 'reset_password', target_user_id: resetTarget.id, new_password: newPassword },
    });
    if (error || data?.error) setMsg(error?.message || data?.error);
    else {
      setMsg(`Password reset for ${resetTarget.name}.`);
      setResetTarget(null);
      setNewPassword('');
    }
  };

  const toggleStatus = async (userId: string, currentActive: boolean) => {
    await supabase.functions.invoke('admin-reset-password', {
      body: { action: 'toggle_status', target_user_id: userId, is_active: !currentActive },
    });
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('employees')}</h1>
        <div className="flex gap-2">
          {isSuperAdmin && (
            <>
              <button onClick={() => setStoreModal(true)} className="flex items-center gap-2 px-3.5 py-2 rounded-xl border dark:border-slate-700 text-sm font-medium">
                <Building2 className="w-4 h-4" /> New Store
              </button>
              <button onClick={() => setEmpModal(true)} className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">
                <Plus className="w-4 h-4" /> New Employee
              </button>
            </>
          )}
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-brand-50 dark:bg-brand-950/50 text-sm">{msg}</div>}

      {/* Stores List */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {stores.map((s) => (
          <div key={s.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800">
            <div className="flex justify-between items-start">
              <div>
                <div className="font-bold">{s.name}</div>
                <div className="text-xs font-mono text-slate-500">{s.code} • {s.city}</div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${s.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {s.is_active ? 'Active' : 'Disabled'}
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-2">{s.address}</div>
          </div>
        ))}
      </div>

      {/* Employees Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">Employee</th>
              <th className="p-3 text-start">Role</th>
              <th className="p-3 text-start">Assigned Store</th>
              <th className="p-3 text-start">{t('status')}</th>
              <th className="p-3 text-end">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td className="p-3">
                  <div className="font-semibold">{emp.profile?.full_name}</div>
                  <div className="text-xs text-slate-500">{emp.profile?.email}</div>
                </td>
                <td className="p-3 uppercase text-xs font-semibold">{emp.role_code.replace('_', ' ')}</td>
                <td className="p-3">{emp.store?.name}</td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs ${emp.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {emp.is_active ? 'Active' : 'Disabled'}
                  </span>
                </td>
                <td className="p-3 text-end">
                  {isSuperAdmin && (
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => setResetTarget({ id: emp.user_id, name: emp.profile?.full_name || '' })}
                        className="p-1.5 rounded-lg border dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Reset Password"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => toggleStatus(emp.user_id, emp.is_active)}
                        className="p-1.5 rounded-lg border dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={emp.is_active ? 'Disable Account' : 'Enable Account'}
                      >
                        {emp.is_active ? <UserX className="w-4 h-4 text-red-600" /> : <UserCheck className="w-4 h-4 text-emerald-600" />}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Store Modal */}
      {storeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreateStore} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">Create Store</h3>
            <input required placeholder="Store Code (e.g. FES-01) *" value={storeForm.code} onChange={(e) => setStoreForm({ ...storeForm, code: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder="Store Name *" value={storeForm.name} onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder="Address *" value={storeForm.address} onChange={(e) => setStoreForm({ ...storeForm, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input required placeholder="City *" value={storeForm.city} onChange={(e) => setStoreForm({ ...storeForm, city: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStoreModal(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Employee Modal */}
      {empModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreateEmployee} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold text-lg">Create Employee Account</h3>
            <input required placeholder="Full Name *" value={empForm.full_name} onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input type="email" required placeholder="Email *" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <input type="password" required minLength={8} placeholder="Temporary Password (min 8 chars) *" value={empForm.password} onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <select required value={empForm.role_code} onChange={(e) => setEmpForm({ ...empForm, role_code: e.target.value as RoleCode })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="admin">Admin</option>
              <option value="store_manager">Store Manager</option>
              <option value="cashier">Cashier</option>
              <option value="accountant">Accountant</option>
            </select>
            <select required value={empForm.store_id} onChange={(e) => setEmpForm({ ...empForm, store_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="">Assign Store...</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEmpModal(false)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">{t('save')}</button>
            </div>
          </form>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleResetPassword} className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-6 space-y-3">
            <h3 className="font-bold">Reset Password: {resetTarget.name}</h3>
            <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-800 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl border text-sm">{t('cancel')}</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-medium">Reset</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
