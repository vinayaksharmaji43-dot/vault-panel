import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LifeBuoy,
  Send,
  AlertCircle,
  CheckCircle2,
  MessageSquare,
  Paperclip,
  X,
  ExternalLink,
  FileImage,
  Headphones,
  MessageCircle,
  Copy,
  Check,
  Compass,
} from 'lucide-react';
import { triggerWebsiteGuideReplay } from '../../lib/tutorialApi';
import { uploadFileToSupabase } from '../../lib/supabase';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import {
  createSupportTicket,
  fetchUserSupportTickets,
  replyToSupportTicketAsCustomer,
} from '../../lib/supportTicketsApi';
import {
  fetchSitePlatformConfig,
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../../lib/siteConfigApi';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../lib/formatters';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { SupportTicketDoc } from '../../types/dashboard';

export const SupportTicketsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [tickets, setTickets] = useState<SupportTicketDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const prefilledOrderId = searchParams.get('orderId') || '';
  const prefilledService = searchParams.get('service') || '';
  const [subject, setSubject] = useState(() =>
    prefilledOrderId ? `Order Help: ${prefilledOrderId}` : ''
  );
  const [message, setMessage] = useState(() =>
    prefilledOrderId
      ? `Order ID: ${prefilledOrderId}${prefilledService ? ` (${prefilledService})` : ''}\nIssue: `
      : ''
  );
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [attachmentPreview, setAttachmentPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [siteConfig, setSiteConfig] = useState<SitePlatformConfig | null>(null);
  const [copiedTg, setCopiedTg] = useState(false);

  useEffect(() => {
    let active = true;
    const loadCfg = async () => {
      try {
        const cfg = await fetchSitePlatformConfig();
        if (active) setSiteConfig(cfg);
      } catch {
        // non-fatal
      }
    };
    void loadCfg();
    const onCfgUpdate = () => void loadCfg();
    window.addEventListener('vault:site-config-updated', onCfgUpdate);
    return () => {
      active = false;
      window.removeEventListener('vault:site-config-updated', onCfgUpdate);
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setError('File size must be under 10 MB.');
      return;
    }

    setAttachedFile(file);
    setError(null);

    if (file.type.startsWith('image/')) {
      setAttachmentPreview(URL.createObjectURL(file));
    } else {
      setAttachmentPreview(null);
    }

    // Fast instant upload in the background right when chosen
    setUploadingAttachment(true);
    setUploadProgress(15);
    try {
      const res = await uploadFileToSupabase(file, {
        bucket: 'vault-assets',
        folder: 'tickets',
        onProgress: (p) => setUploadProgress(p),
      });
      setUploadedUrl(res.url);
    } catch {
      // Fallback already handled inside helper
      setUploadedUrl(URL.createObjectURL(file));
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleRemoveAttachment = () => {
    setAttachedFile(null);
    setUploadedUrl(null);
    setAttachmentPreview(null);
  };

  const fetchTickets = async (uid: string) => {
    return fetchUserSupportTickets(uid);
  };

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user) return;
      try {
        const list = await fetchTickets(user.uid);
        if (active) setTickets(list);
      } catch (err) {
        if (active) setError((err as Error)?.message || 'Failed to load support tickets.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 3 || cleanSubject.length > 150) {
      setError('Subject must be between 3 and 150 characters.');
      return;
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
      setError('Issue description must be between 10 and 2000 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      let finalAttachmentUrl = uploadedUrl;

      // If upload is still in-flight when user hits submit
      if (attachedFile && !finalAttachmentUrl) {
        setUploadingAttachment(true);
        const uploadRes = await uploadFileToSupabase(attachedFile, 'vault-assets', 'tickets');
        finalAttachmentUrl = uploadRes.url;
      }

      const createdTicket = await createSupportTicket({
        userId: user.uid,
        userEmail: user.email || '',
        subject: cleanSubject,
        message: cleanMessage,
        attachmentUrl: finalAttachmentUrl,
        attachmentName: attachedFile ? attachedFile.name : null,
      });
      setSubject('');
      setMessage('');
      setAttachedFile(null);
      setUploadedUrl(null);
      setAttachmentPreview(null);
      setSuccessMsg('Support ticket submitted successfully.');
      setTickets((prev) => [createdTicket, ...prev.filter((t) => t.id !== createdTicket.id)]);
      const updated = await fetchTickets(user.uid).catch(() => null);
      if (updated) setTickets(updated);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to submit support ticket.');
    } finally {
      setSubmitting(false);
      setUploadingAttachment(false);
    }
  };

  const handleCustomerReply = async (ticketId: string) => {
    const text = (replyDrafts[ticketId] || '').trim();
    if (!text || replyingId) return;
    setReplyingId(ticketId);
    setError(null);
    try {
      const updated = await replyToSupportTicketAsCustomer({
        ticketId,
        message: text,
      });
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? updated : t))
      );
      setSuccessMsg('Reply sent to support team.');
    } catch (err) {
      setError((err as Error)?.message || 'Failed to send reply.');
    } finally {
      setReplyingId(null);
    }
  };

  const supportTgRaw = getEffectiveSupportTelegram(siteConfig);
  const supportTgUrl = normalizeTelegramLink(supportTgRaw);
  const supportTgDisplay = formatTelegramDisplay(supportTgRaw) || supportTgRaw;
  const channelTgUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const channelTgDisplay =
    formatTelegramDisplay(siteConfig?.telegramChannelUrl) ||
    siteConfig?.telegramChannelUrl ||
    '';

  const handleCopyTgSupport = async () => {
    if (!supportTgDisplay) return;
    try {
      await navigator.clipboard.writeText(supportTgDisplay);
      setCopiedTg(true);
      window.setTimeout(() => setCopiedTg(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Support Tickets</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Create a support request, track status updates, and view Admin replies.
          </p>
        </div>
        <button
          type="button"
          onClick={() => triggerWebsiteGuideReplay()}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 transition-all cursor-pointer active:scale-95"
        >
          <Compass className="w-4 h-4 text-emerald-300" />
          <span>Website Guide</span>
        </button>
      </div>

      {(supportTgRaw || channelTgUrl) && (
        <div className="rounded-2xl bg-gradient-to-r from-sky-950/60 via-slate-900/90 to-indigo-950/60 border border-sky-500/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Headphones className="w-3.5 h-3.5" />
              <span>Instant Telegram Support &amp; Updates</span>
            </div>
            <p className="text-xs text-slate-300">
              Need fast assistance with orders or deposits? Contact our Telegram support directly or join the official channel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {supportTgRaw && (
              <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs">
                <span className="font-mono font-bold text-cyan-300">{supportTgDisplay}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyTgSupport()}
                  title="Copy Support Telegram ID"
                  className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                >
                  {copiedTg ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                {supportTgUrl && (
                  <a
                    href={supportTgUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 ml-1 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 font-semibold transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </a>
                )}
              </div>
            )}
            {channelTgUrl && (
              <a
                href={channelTgUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-xs font-bold text-white shadow-md shadow-sky-500/25 transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{channelTgDisplay || 'Join Channel'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs sm:text-sm text-emerald-300 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Create Ticket Form */}
      <form
        onSubmit={handleCreateTicket}
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 space-y-4 max-w-3xl"
      >
        <h3 className="text-base font-bold text-white">Create New Support Ticket</h3>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Question about Order #VP-12345"
            maxLength={150}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Describe Your Issue
          </label>
          <textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Provide order IDs or details so our team can assist quickly..."
            maxLength={2000}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none resize-none"
          />
        </div>

        {/* File Attachment */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Attachment / Screenshot
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 hover:text-white cursor-pointer transition-colors">
              <Paperclip className="w-4 h-4 text-cyan-400" />
              <span>Choose Screenshot / Receipt</span>
              <input
                type="file"
                accept="image/*,.pdf,.txt,.log"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {attachedFile && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-200">
                <FileImage className="w-3.5 h-3.5 text-cyan-400" />
                <span className="max-w-[200px] truncate">{attachedFile.name}</span>
                <span className="text-slate-400 text-[10px]">
                  ({(attachedFile.size / 1024).toFixed(0)} KB)
                </span>
                {uploadingAttachment ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-cyan-400 font-medium ml-1">
                    <SquareMorphLoader className="w-3 h-3" /> Uploading ({uploadProgress}%)...
                  </span>
                ) : uploadedUrl ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold ml-1">
                    <CheckCircle2 className="w-3 h-3" /> Ready
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={handleRemoveAttachment}
                  className="text-slate-400 hover:text-rose-400 ml-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
          {attachmentPreview && (
            <div className="mt-2">
              <img
                src={attachmentPreview}
                alt="Preview"
                className="h-28 rounded-lg border border-slate-800 object-cover"
              />
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || uploadingAttachment}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer disabled:opacity-60"
        >
          {submitting || uploadingAttachment ? (
            <SquareMorphLoader className="w-4 h-4" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span>
            {uploadingAttachment
              ? 'Uploading...'
              : submitting
              ? 'Submitting...'
              : 'Submit Ticket'}
          </span>
        </button>
      </form>

      {/* Previous Tickets List */}
      <div className="space-y-4">
        <h3 className="text-base font-bold text-white">Previous Tickets</h3>

        {loading ? (
          <TableSkeleton rows={3} />
        ) : tickets.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-10 text-center">
            <LifeBuoy className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-white mb-1">No support tickets yet</h4>
            <p className="text-xs text-slate-400">
              Need help? Use the form above to reach the VAULT PANEL support team.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {tickets.map((ticket) => (
              <div
                key={ticket.id}
                className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm sm:text-base font-bold text-white">{ticket.subject}</h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      ticket.status === 'Resolved' || ticket.status === 'Closed'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : ticket.status === 'In Progress'
                        ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {ticket.status}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {ticket.message}
                </p>

                {ticket.attachmentUrl && (
                  <div className="pt-1">
                    <a
                      href={ticket.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500/50 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>View Attachment ({ticket.attachmentName || 'Receipt'})</span>
                      <ExternalLink className="w-3 h-3 ml-0.5" />
                    </a>
                  </div>
                )}

                <div className="text-[11px] text-slate-400">
                  Submitted: {formatDate(ticket.createdAt)}
                </div>

                {ticket.adminReply && (!ticket.messages || ticket.messages.length === 0) && (
                  <div className="mt-3 p-4 rounded-xl bg-slate-950/90 border border-indigo-500/30 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Admin Reply</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200">{ticket.adminReply}</p>
                  </div>
                )}

                {Array.isArray(ticket.messages) && ticket.messages.length > 1 && (
                  <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
                    {ticket.messages.slice(1).map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border text-xs space-y-1 ${
                          m.senderRole === 'admin'
                            ? 'bg-slate-950/90 border-indigo-500/30'
                            : 'bg-slate-950/60 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-bold ${
                              m.senderRole === 'admin' ? 'text-cyan-400' : 'text-amber-300'
                            }`}
                          >
                            {m.senderRole === 'admin' ? m.senderName || 'Admin Support' : 'You'}
                          </span>
                          <span className="text-[10px] text-slate-500">{formatDate(m.createdAt)}</span>
                        </div>
                        <p className="text-slate-200 whitespace-pre-wrap">{m.message}</p>
                      </div>
                    ))}
                  </div>
                )}

                {ticket.status !== 'Closed' && (
                  <div className="pt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={replyDrafts[ticket.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                      }
                      placeholder="Write a follow-up reply..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/50"
                    />
                    <button
                      type="button"
                      disabled={replyingId === ticket.id || !(replyDrafts[ticket.id] || '').trim()}
                      onClick={() => void handleCustomerReply(ticket.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{replyingId === ticket.id ? 'Sending...' : 'Reply'}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
