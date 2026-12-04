import React, { useEffect, useState, useCallback } from 'react';
import { History } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../contexts/I18nContext';

export const AuditLogsPage: React.FC = () => {
  const { t } = useI18n();
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [filterOp, setFilterOp] = useState('');

  const loadLogs = useCallback(async () => {
    let q = supabase
      .from('audit_logs')
      .select('*, profile:profiles(full_name, email), store:stores(name)')
      .order('created_at', { ascending: false })
      .limit(150);
    if (filterOp) q = q.ilike('operation_type', `%${filterOp}%`);
    const { data } = await q;
    setLogs((data as Array<Record<string, unknown>>) || []);
  }, [filterOp]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <History className="w-6 h-6 text-brand-600" />
          <span>{t('auditLogs')}</span>
        </h1>
        <input
          placeholder="Filter operation (e.g. SALE, TRANSFER, LOGIN)..."
          value={filterOp}
          onChange={(e) => setFilterOp(e.target.value)}
          className="px-3 py-2 rounded-xl border dark:border-slate-700 bg-white dark:bg-slate-900 text-sm w-72"
        />
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3 text-start">Timestamp</th>
              <th className="p-3 text-start">User</th>
              <th className="p-3 text-start">Operation</th>
              <th className="p-3 text-start">Record</th>
              <th className="p-3 text-start">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-slate-800">
            {logs.map((l) => (
              <tr key={String(l.id)}>
                <td className="p-3 text-xs text-slate-500">{new Date(String(l.created_at)).toLocaleString()}</td>
                <td className="p-3 text-xs">{(l.profile as { full_name?: string })?.full_name || 'System'}</td>
                <td className="p-3 font-mono text-xs font-semibold">{String(l.operation_type)}</td>
                <td className="p-3 text-xs font-mono">{String(l.table_name || '')} {l.record_id ? `#${String(l.record_id).slice(0, 8)}` : ''}</td>
                <td className="p-3 text-xs font-mono text-slate-500 max-w-xs truncate">
                  {l.new_values ? JSON.stringify(l.new_values) : '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
