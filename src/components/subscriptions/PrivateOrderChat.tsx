import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  X,
  Loader2,
  FileText,
  Download,
  ExternalLink,
  ShieldCheck,
  Wifi,
  CheckCheck,
  Image as ImageIcon,
} from 'lucide-react';
import {
  fetchOrderAttachmentSignedUrl,
  fetchOrderChatMessages,
  markOrderChatRead,
  sendOrderChatMessage,
  subscribeToOrderChat,
  uploadOrderAttachmentFile,
} from '../../lib/subscriptionsApi';
import {
  formatSubscriptionPrice,
  getSubscriptionOrderStatusBadge,
} from '../../lib/subscriptionPricing';
import { formatDate } from '../../lib/formatters';
import { useToast } from '../admin/ToastProvider';
import type {
  SubscriptionContactSettings,
  SubscriptionOrder,
  SubscriptionOrderAttachment,
  SubscriptionOrderMessage,
} from '../../types/subscriptions';

interface PrivateOrderChatProps {
  orderId: string;
  viewerRole: 'customer' | 'admin';
  contactSettings?: SubscriptionContactSettings;
  onOrderUpdated?: (order: SubscriptionOrder) => void;
}

export const PrivateOrderChat: React.FC<PrivateOrderChatProps> = ({
  orderId,
  viewerRole,
  contactSettings,
  onOrderUpdated,
}) => {
  const { showToast } = useToast();
  const [order, setOrder] = useState<SubscriptionOrder | null>(null);
  const [messages, setMessages] = useState<SubscriptionOrderMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveMode, setLiveMode] = useState<'realtime' | 'polling'>('polling');

  const [draftText, setDraftText] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);

  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingAttIds, setLoadingAttIds] = useState<Record<string, boolean>>({});

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef<number>(0);

  const loadChat = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchOrderChatMessages(orderId);
        setOrder(res.order);
        onOrderUpdated?.(res.order);
        setMessages((prev) => {
          if (silent && res.messages.length > prevCountRef.current && prev.length > 0) {
            const newest = res.messages[res.messages.length - 1];
            if (newest && newest.sender_role !== viewerRole) {
              showToast('info', `New message on ${res.order.order_code} from ${newest.sender_name}`);
            }
          }
          prevCountRef.current = res.messages.length;
          return res.messages;
        });

        // Mark incoming unread messages as read
        const hasUnread = res.messages.some((m) =>
          viewerRole === 'admin' ? !m.is_read_by_admin : !m.is_read_by_customer
        );
        if (hasUnread) {
          markOrderChatRead(orderId, viewerRole).catch(() => {});
        }
      } catch (err: unknown) {
        if (!silent) {
          setError((err as Error)?.message || 'Unable to load order conversation.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [orderId, viewerRole, onOrderUpdated, showToast]
  );

  useEffect(() => {
    prevCountRef.current = 0;
    loadChat(false);
  }, [orderId, loadChat]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    subscribeToOrderChat(orderId, {
      onNewMessage: () => loadChat(true),
      onOrderUpdate: () => loadChat(true),
      onModeChange: (mode) => setLiveMode(mode),
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      cleanup?.();
    };
  }, [orderId, loadChat]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleResolveAttachmentUrl = async (att: SubscriptionOrderAttachment) => {
    if (signedUrls[att.id]) {
      window.open(signedUrls[att.id], '_blank', 'noopener,noreferrer');
      return;
    }
    setLoadingAttIds((prev) => ({ ...prev, [att.id]: true }));
    try {
      const res = await fetchOrderAttachmentSignedUrl(orderId, att.id);
      setSignedUrls((prev) => ({ ...prev, [att.id]: res.url }));
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to open attachment.');
    } finally {
      setLoadingAttIds((prev) => ({ ...prev, [att.id]: false }));
    }
  };

  const handleLoadImagePreview = async (att: SubscriptionOrderAttachment) => {
    if (signedUrls[att.id] || loadingAttIds[att.id]) return;
    setLoadingAttIds((prev) => ({ ...prev, [att.id]: true }));
    try {
      const res = await fetchOrderAttachmentSignedUrl(orderId, att.id);
      setSignedUrls((prev) => ({ ...prev, [att.id]: res.url }));
    } catch {
      // ignore silent preview fetch failure
    } finally {
      setLoadingAttIds((prev) => ({ ...prev, [att.id]: false }));
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('warning', 'Attachment must be under 10 MB.');
      return;
    }
    setPendingFile(file);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const text = draftText.trim();
    if (!text && !pendingFile) return;

    setSending(true);
    try {
      let uploadedAtt: {
        storagePath: string;
        fileName: string;
        mimeType: string;
        fileSize: number;
      } | null = null;

      if (pendingFile) {
        uploadedAtt = await uploadOrderAttachmentFile(orderId, pendingFile);
      }

      const created = await sendOrderChatMessage(orderId, {
        messageText: text,
        senderRolePreference: viewerRole,
        attachment: uploadedAtt,
      });

      setMessages((prev) => [...prev, created]);
      prevCountRef.current += 1;
      setDraftText('');
      setPendingFile(null);
    } catch (err: unknown) {
      showToast('error', (err as Error)?.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[360px] rounded-2xl bg-slate-900/60 border border-slate-800">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>Loading encrypted private order chat...</span>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
        {error || 'Order chat is unavailable.'}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-[480px] max-h-[75vh] rounded-2xl bg-slate-900/75 border border-slate-800 overflow-hidden">
      {/* Chat Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-950/75 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-extrabold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 rounded-lg">
              {order.order_code}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getSubscriptionOrderStatusBadge(
                order.status
              )}`}
            >
              {order.status}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
              <Wifi className="w-2.5 h-2.5" />
              {liveMode === 'realtime' ? 'Realtime' : 'Live Sync'}
            </span>
          </div>
          <div className="text-xs text-slate-300 font-semibold truncate mt-1">
            {order.service_name_snapshot} — {order.plan_name_snapshot} ({order.plan_duration_snapshot}) •{' '}
            <span className="text-white font-bold">
              {formatSubscriptionPrice(order.price_snapshot, order.currency)}
            </span>
          </div>
        </div>

        {/* Optional Official Contact Links */}
        {viewerRole === 'customer' &&
          contactSettings &&
          (contactSettings.whatsapp_enabled ||
            contactSettings.telegram_enabled ||
            contactSettings.instagram_enabled) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {contactSettings.whatsapp_enabled && contactSettings.whatsapp_url && (
                <a
                  href={contactSettings.whatsapp_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[10px] font-semibold hover:bg-emerald-500/20"
                >
                  <span>WhatsApp</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
              {contactSettings.telegram_enabled && contactSettings.telegram_url && (
                <a
                  href={contactSettings.telegram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/10 text-sky-300 border border-sky-500/25 text-[10px] font-semibold hover:bg-sky-500/20"
                >
                  <span>Telegram</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
              {contactSettings.instagram_enabled && contactSettings.instagram_url && (
                <a
                  href={contactSettings.instagram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-500/10 text-pink-300 border border-pink-500/25 text-[10px] font-semibold hover:bg-pink-500/20"
                >
                  <span>Instagram</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
          )}
      </div>

      {/* Security Banner */}
      <div className="px-4 py-2 bg-indigo-500/10 border-b border-indigo-500/20 flex items-center gap-2 text-[11px] text-indigo-200">
        <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
        <span>
          Private order conversation between{' '}
          <strong>{order.customer_name}</strong> and authorized Vault Panel admins. Do not share
          passwords or OTPs.
        </span>
      </div>

      {/* Messages Timeline */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/40">
        {messages.length === 0 ? (
          <div className="text-center py-10 px-4">
            <p className="text-xs font-semibold text-slate-400">
              No messages yet for order <span className="text-cyan-300">{order.order_code}</span>.
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {viewerRole === 'customer'
                ? 'Send a message here anytime — an admin will respond shortly with your authorized voucher or activation steps.'
                : 'Start the conversation with the customer for this order.'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.sender_role === viewerRole;
            const isReadByOther =
              msg.sender_role === 'customer' ? msg.is_read_by_admin : msg.is_read_by_customer;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">{msg.sender_name}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                      msg.sender_role === 'admin'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-indigo-500/15 text-indigo-300'
                    }`}
                  >
                    {msg.sender_role === 'admin' ? 'Admin' : 'Customer'}
                  </span>
                  <span>• {formatDate(msg.created_at)}</span>
                </div>

                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm space-y-2 ${
                    isOwn
                      ? 'bg-gradient-to-br from-indigo-600/90 to-cyan-600/80 text-white rounded-tr-sm shadow-md shadow-indigo-600/15'
                      : 'bg-slate-900 border border-slate-800 text-slate-100 rounded-tl-sm'
                  }`}
                >
                  {msg.message_text && (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                      {msg.message_text}
                    </p>
                  )}

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {msg.attachments.map((att) => {
                        const isImage = att.mime_type.startsWith('image/');
                        const previewUrl = signedUrls[att.id];

                        return (
                          <div
                            key={att.id}
                            className="rounded-xl bg-slate-950/60 border border-white/10 p-2.5 space-y-2"
                          >
                            {isImage && previewUrl && (
                              <a
                                href={previewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="block overflow-hidden rounded-lg"
                              >
                                <img
                                  src={previewUrl}
                                  alt={att.file_name}
                                  className="max-h-56 w-auto rounded-lg object-contain"
                                />
                              </a>
                            )}

                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-2 min-w-0">
                                {isImage ? (
                                  <ImageIcon className="w-3.5 h-3.5 text-cyan-300 flex-shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-indigo-300 flex-shrink-0" />
                                )}
                                <span className="truncate font-medium">{att.file_name}</span>
                              </div>
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                {isImage && !previewUrl && (
                                  <button
                                    type="button"
                                    onClick={() => handleLoadImagePreview(att)}
                                    disabled={loadingAttIds[att.id]}
                                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-cyan-300 cursor-pointer"
                                  >
                                    {loadingAttIds[att.id] ? 'Loading...' : 'Preview'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleResolveAttachmentUrl(att)}
                                  disabled={loadingAttIds[att.id]}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-white cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Open</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {isOwn && (
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5 px-1">
                    <CheckCheck
                      className={`w-3 h-3 ${isReadByOther ? 'text-cyan-400' : 'text-slate-500'}`}
                    />
                    <span>{isReadByOther ? 'Read' : 'Sent'}</span>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Pending Attachment Preview */}
      {pendingFile && (
        <div className="px-4 py-2 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-cyan-300">
            <Paperclip className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate font-medium">{pendingFile.name}</span>
            <span className="text-slate-500">
              ({(pendingFile.size / 1024).toFixed(0)} KB)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPendingFile(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Message Composer */}
      <form
        onSubmit={handleSend}
        className="p-3 sm:p-4 bg-slate-950/80 border-t border-slate-800 flex items-end gap-2"
      >
        <label
          className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer flex-shrink-0"
          title="Attach image or document (max 10 MB)"
        >
          <Paperclip className="w-4 h-4" />
          <input
            type="file"
            accept="image/*,.pdf,.txt,.doc,.docx"
            onChange={handleFilePick}
            className="hidden"
          />
        </label>

        <textarea
          rows={1}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend(e);
            }
          }}
          placeholder="Type a private message..."
          maxLength={4000}
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-500 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none resize-none max-h-28"
        />

        <button
          type="submit"
          disabled={sending || (!draftText.trim() && !pendingFile)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-50 text-xs font-bold text-white shadow-md shadow-indigo-600/20 transition-all cursor-pointer flex-shrink-0"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
};
