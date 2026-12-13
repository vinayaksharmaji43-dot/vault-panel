import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import {
  collection,
  getDocs,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatDate } from '../../lib/formatters';
import { fetchAdminActivityEvents } from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import type { AdminActivityLog } from '../../types/admin';

export const AdminActivityLogsPage: React.FC = () => {
  const [logs, setLogs] = useState<AdminActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const { showToast } = useToast();

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const [serverEvents, fsSnap] = await Promise.all([
        fetchAdminActivityEvents().catch(() => []),
        getDocs(query(collection(db, 'adminActivityLogs'), orderBy('createdAt', 'desc'), limit(100))).catch(() => null),
      ]);
      const list: AdminActivityLog[] = serverEvents.map((e) => ({
        id: e.id,
        adminUid: e.userId || 'system',
        adminEmail: e.userEmail || 'system',
        action: e.type.toUpperCase(),
        details: e.description,
        targetCollection: e.status,
        targetDocId: e.userId || undefined,
        createdAt: e.createdAt,
      }));
      if (fsSnap) {
        fsSnap.forEach((d) => {
          if (!list.some((x) => x.id === d.id)) {
            list.push({ id: d.id, ...d.data() } as AdminActivityLog);
          }
        });
      }
      setLogs(list);
    } catch (err: any) {
      showToast('error', 'Error fetching activity logs: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filtered = logs.filter((l) => {
    const term = search.toLowerCase();
    return (
      l.action.toLowerCase().includes(term) ||
      l.adminEmail.toLowerCase().includes(term) ||
      l.details.toLowerCase().includes(term) ||
      (l.targetDocId || '').toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Admin Activity Logs</h1>
        <p className="text-sm text-slate-400">
          Immutable audit trail of administrative modifications, balance adjustments, and privilege grants
        </p>
      </div>

      {/* Search */}
      <div className="relative w-full">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search logs by action, admin email, or target ID..."
          className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none"
        />
      </div>

      {/* Logs Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Admin Email</th>
                <th className="px-5 py-3.5">Audit Details</th>
                <th className="px-5 py-3.5">Target</th>
                <th className="px-5 py-3.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    Loading activity logs...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    No activity logs recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5">
                      <span className="font-mono font-bold text-amber-400 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-200">
                      {log.adminEmail}
                    </td>
                    <td className="px-5 py-3.5 text-slate-300 max-w-[340px] truncate leading-relaxed">
                      {log.details}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[11px] text-slate-400">
                      {log.targetCollection ? `${log.targetCollection}/${log.targetDocId?.slice(0, 8)}...` : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-slate-400">{formatDate(log.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
