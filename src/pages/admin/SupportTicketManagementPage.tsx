import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  Filter,
  Send,
  FileText,
  X,
  MessageSquare,
  Paperclip,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  ZoomIn,
} from 'lucide-react';
import { formatDate } from '../../lib/formatters';
import { dispatchNotification } from '../../lib/notificationsApi';
import {
  fetchAllSupportTicketsForAdmin,
  markTicketReadByAdminClient,
  replyToSupportTicket,
  updateSupportTicketStatus,
} from '../../lib/supportTicketsApi';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { AdminSupportTicket, TicketStatus } from '../../types/admin';

function isImageAttachment(url?: string | null, name?: string | null): boolean {
  const target = `${name || ''} ${url || ''}`.toLowerCase();
  if (target.includes('.pdf')) return false;
  return (
    /\.(png|jpe?g|webp|gif)(\?|$|\s)/i.test(target) ||
    Boolean(url && url.startsWith('blob:'))
  );
}

export const SupportTicketManagementPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TicketStatus>('All');
  const [selectedTicket, setSelectedTicket] = useState<AdminSupportTicket | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Conversation & Notes states
  const [replyText, setReplyText] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [assignee, setAssignee] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();

  const openTicket = (t: AdminSupportTicket) => {
    setSelectedTicket(t);
    setReplyText(t.adminReply || '');
    setInternalNotes(t.internalNotes || '');
    setAssignee(t.assignedToName || '');
    if (t.unreadByAdmin) {
      setTickets((prev) => prev.map((x) => (x.id === t.id ? { ...x, unreadByAdmin: false } : x)));
      void markTicketReadByAdminClient(t.id);
    }
  };

  const fetchTickets = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchAllSupportTicketsForAdmin();
      setTickets(list);
      const targetParam = searchParams.get('ticket');
      if (targetParam) {
        const match = list.find((t) => t.id === targetParam || t.ticketId === targetParam);
        if (match) {
          openTicket(match);
          setSearchParams({}, { replace: true });
        }
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to load tickets.';
      setLoadError(msg);
      showToast('error', 'Failed to load tickets: ' + msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSendReply = async () => {
    if (!selectedTicket || !replyText.trim()) {
      showToast('warning', 'Please provide a reply message.');
      return;
    }

    setSubmittingReply(true);
    try {
      const assignedName = assignee.trim() || user?.displayName || 'Support Team';
      // 1. Update ticket record
      await replyToSupportTicket({
        ticket: selectedTicket,
        adminReply: replyText.trim(),
        assignedToName: assignedName,
        internalNotes: internalNotes.trim(),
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
      void fetchTickets();
      setSelectedTicket((prev) =>
        prev
          ? {
              ...prev,
              adminReply: replyText.trim(),
              status: 'In Progress',
              internalNotes: internalNotes.trim(),
              assignedToName: assignedName,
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
      await updateSupportTicketStatus(selectedTicket, newStatus);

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
      {loadError && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchTickets()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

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
                      <div className="flex items-center gap-2">
                        <span>{t.ticketId || t.id.slice(0, 8)}</span>
                        {t.unreadByAdmin && (
                          <span className="px-1.5 py-0.5 rounded bg-[#2B3BFF]/25 border border-[#5265FF]/50 text-[#9AA8FF] text-[10px] font-bold">
                            Unread
                          </span>
                        )}
                      </div>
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

            {/* Conversation Thread */}
            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
              {(Array.isArray(selectedTicket.messages) && selectedTicket.messages.length > 0
                ? selectedTicket.messages
                : [
                    {
                      id: `init_${selectedTicket.id}`,
                      senderRole: 'user' as const,
                      senderEmail: selectedTicket.userEmail,
                      message: selectedTicket.message,
                      attachmentUrl: selectedTicket.attachmentUrl || null,
                      attachmentName: selectedTicket.attachmentName || null,
                      createdAt: String(selectedTicket.createdAt || ''),
                    },
                    ...(selectedTicket.adminReply
                      ? [
                          {
                            id: `adm_${selectedTicket.id}`,
                            senderRole: 'admin' as const,
                            senderName: selectedTicket.assignedToName || 'Support Team',
                            message: selectedTicket.adminReply,
                            createdAt: String(selectedTicket.updatedAt || ''),
                          },
                        ]
                      : []),
                  ]
              ).map((msg) => {
                const isImg = isImageAttachment(msg.attachmentUrl, msg.attachmentName);
                return (
                  <div
                    key={msg.id}
                    className={`p-4 rounded-xl border space-y-2 text-xs ${
                      msg.senderRole === 'admin'
                        ? 'bg-indigo-950/35 border-indigo-500/35'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-bold ${
                          msg.senderRole === 'admin' ? 'text-cyan-400' : 'text-amber-300'
                        }`}
                      >
                        {msg.senderRole === 'admin'
                          ? msg.senderName || 'Admin Support'
                          : msg.senderEmail || selectedTicket.userEmail}
                      </span>
                      {msg.createdAt && (
                        <span className="text-[10px] text-slate-500">{formatDate(msg.createdAt)}</span>
                      )}
                    </div>
                    <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{msg.message}</p>

                    {msg.attachmentUrl && (
                      <div className="pt-2 border-t border-slate-800/80 space-y-2">
                        {isImg && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(msg.attachmentUrl || null)}
                            className="group relative inline-block rounded-xl overflow-hidden border border-slate-700 hover:border-cyan-400/60 transition-colors cursor-pointer"
                          >
                            <img
                              src={msg.attachmentUrl}
                              alt={msg.attachmentName || 'Customer Screenshot'}
                              className="max-h-48 max-w-full object-contain bg-slate-900"
                            />
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-950/85 text-[10px] font-semibold text-white opacity-90 group-hover:opacity-100">
                              <ZoomIn className="w-3 h-3" />
                              Full Size
                            </span>
                          </button>
                        )}
                        <div>
                          <a
                            href={msg.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 hover:text-white transition-colors"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>View File: {msg.attachmentName || 'Receipt / Screenshot'}</span>
                            <ExternalLink className="w-3 h-3 ml-0.5" />
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-slate-300 font-semibold">
                  Official Response to Customer (Will trigger customer notification)
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'Payment Verified',
                    text: 'Your payment has been verified and credited to your wallet. Thank you for your patience!',
                  },
                  {
                    label: 'Order Processing',
                    text: 'Your order is currently being processed by our server and should start shortly.',
                  },
                  {
                    label: 'Need Screenshot',
                    text: 'Please share a clear payment receipt / screenshot or UTR number so we can verify this quickly.',
                  },
                  {
                    label: 'Issue Resolved',
                    text: 'Your issue has been resolved. Let us know if you need any further assistance!',
                  },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setReplyText(tpl.text)}
                    className="px-2.5 py-1 rounded-lg bg-[#2B3BFF]/15 hover:bg-[#2B3BFF]/30 border border-[#5265FF]/35 text-[#9AA8FF] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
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

      {/* Full-Size Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-xl bg-slate-900 border border-slate-700 text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size attachment"
            className="max-w-full max-h-[90vh] rounded-xl border border-slate-700 shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
