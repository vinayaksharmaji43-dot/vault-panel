import React, { useEffect, useState } from 'react';
import {
  Search,
  Filter,
  Send,
  FileText,
  X,
  MessageSquare,
  Paperclip,
  ExternalLink,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatDate } from '../../lib/formatters';
import { dispatchNotification } from '../../lib/notificationsApi';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { AdminSupportTicket, TicketStatus } from '../../types/admin';

export const SupportTicketManagementPage: React.FC = () => {
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TicketStatus>('All');
  const [selectedTicket, setSelectedTicket] = useState<AdminSupportTicket | null>(null);

  // Conversation & Notes states
  const [replyText, setReplyText] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [assignee, setAssignee] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchTickets = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'supportTickets'));
      const list: AdminSupportTicket[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as AdminSupportTicket));
      list.sort((a, b) => {
        const tA = (a.createdAt as any)?.seconds || 0;
        const tB = (b.createdAt as any)?.seconds || 0;
        return tB - tA;
      });
      setTickets(list);
    } catch (err: any) {
      showToast('error', 'Failed to load tickets: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  const openTicket = (t: AdminSupportTicket) => {
    setSelectedTicket(t);
    setReplyText(t.adminReply || '');
    setInternalNotes(t.internalNotes || '');
    setAssignee(t.assignedToName || '');
  };

  const handleSendReply = async () => {
    if (!selectedTicket || !replyText.trim()) {
      showToast('warning', 'Please provide a reply message.');
      return;
    }

    setSubmittingReply(true);
    try {
      // 1. Update ticket record
      await updateDoc(doc(db, 'supportTickets', selectedTicket.id), {
        adminReply: replyText.trim(),
        status: 'In Progress',
        assignedToName: assignee.trim() || user?.displayName || 'Support Team',
        internalNotes: internalNotes.trim(),
        updatedAt: serverTimestamp(),
      });

      // 2. Dispatch notification to the customer user
      await dispatchNotification({
        targetType: 'selected',
        userId: selectedTicket.userId,
        recipientEmail: selectedTicket.userEmail,
        type: 'admin',
        title: `Reply Received: ${selectedTicket.subject}`,
        message: replyText.trim().slice(0, 150) + (replyText.length > 150 ? '...' : ''),
        sentBy: user?.email || 'admin',
      }).catch(() => undefined);

      showToast('success', 'Reply dispatched and user notified.');
      fetchTickets();
      setSelectedTicket((prev) =>
        prev
          ? {
              ...prev,
              adminReply: replyText.trim(),
              status: 'In Progress',
              internalNotes: internalNotes.trim(),
              assignedToName: assignee.trim() || user?.displayName || 'Support Team',
            }
          : null
      );
    } catch (err: any) {
      showToast('error', 'Reply error: ' + err.message);
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleUpdateStatus = async (newStatus: TicketStatus) => {
    if (!selectedTicket) return;
    try {
      await updateDoc(doc(db, 'supportTickets', selectedTicket.id), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });

      setSelectedTicket((prev) => (prev ? { ...prev, status: newStatus } : null));
      setTickets((prev) =>
        prev.map((t) => (t.id === selectedTicket.id ? { ...t, status: newStatus } : t))
      );
      showToast('success', `Ticket status set to ${newStatus}.`);
    } catch (err: any) {
      showToast('error', 'Failed to update ticket status: ' + err.message);
    }
  };

  const filtered = tickets.filter((t) => {
    const term = search.toLowerCase();
    const matchesSearch =
      (t.ticketId || t.id).toLowerCase().includes(term) ||
      t.userEmail.toLowerCase().includes(term) ||
      t.subject.toLowerCase().includes(term) ||
      t.message.toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Support Ticket Management</h1>
        <p className="text-sm text-slate-400">
          Respond to customer queries, assign support agents, manage internal notes, and resolve issues
        </p>
      </div>

      {/* Filter and search */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ticket ID, email, or subject..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
            <option value="Closed">Closed</option>
          </select>
        </div>
      </div>

      {/* Tickets List */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Ticket ID</th>
                <th className="px-5 py-3.5">Customer Email</th>
                <th className="px-5 py-3.5">Subject</th>
                <th className="px-5 py-3.5">Assigned To</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Created</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Loading tickets...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No support tickets found.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-white">
                      {t.ticketId || t.id.slice(0, 8)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300 font-mono">{t.userEmail}</td>
                    <td className="px-5 py-3.5 font-medium text-white max-w-[240px] truncate">
                      {t.subject}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">
                      {t.assignedToName || 'Unassigned'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          t.status === 'Resolved'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : t.status === 'In Progress'
                            ? 'bg-cyan-500/15 text-cyan-400'
                            : t.status === 'Open'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">{formatDate(t.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => openTicket(t)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
                      >
                        Open Ticket
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ticket Conversation & Notes Drawer */}
      {selectedTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-amber-400" />
                  <span>Ticket: {selectedTicket.subject}</span>
                </h2>
                <p className="text-xs text-slate-400">From: {selectedTicket.userEmail}</p>
              </div>
              <button onClick={() => setSelectedTicket(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Customer Message */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="text-slate-400 font-semibold">User Message:</div>
              <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{selectedTicket.message}</p>

              {selectedTicket.attachmentUrl && (
                <div className="pt-2 border-t border-slate-800/80">
                  <span className="text-[11px] text-slate-400 font-medium block mb-1">
                    Customer Attachment:
                  </span>
                  <a
                    href={selectedTicket.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 hover:text-white transition-colors"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>View File: {selectedTicket.attachmentName || 'Receipt / Screenshot'}</span>
                    <ExternalLink className="w-3 h-3 ml-0.5" />
                  </a>
                </div>
              )}
            </div>

            {/* Status & Assignment controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Assigned Support Staff</label>
                <input
                  type="text"
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Ticket Status</label>
                <div className="flex gap-2">
                  {(['Open', 'In Progress', 'Resolved', 'Closed'] as TicketStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleUpdateStatus(st)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        selectedTicket.status === st
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Internal Staff Notes */}
            <div className="space-y-1 text-xs">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>Internal Staff Notes (Not visible to customer)</span>
              </label>
              <textarea
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Private notes for support colleagues..."
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
              />
            </div>

            {/* Official Admin Reply */}
            <div className="space-y-2 text-xs">
              <label className="block text-slate-300 font-semibold">
                Official Response to Customer (Will trigger customer notification)
              </label>
              <textarea
                rows={4}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write your formal support reply here..."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
              />
              <button
                onClick={handleSendReply}
                disabled={submittingReply}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold hover:brightness-110 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingReply ? 'Sending...' : 'Send Reply & Notify User'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
