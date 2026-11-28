import React, { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  LifeBuoy,
  Send,
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Paperclip,
  X,
  ExternalLink,
  FileImage,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { uploadFileToSupabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../lib/formatters';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { SupportTicketDoc } from '../../types/dashboard';

export const SupportTicketsPage: React.FC = () => {
  const { user } = useAuth();
  const [tickets, setTickets] = useState<SupportTicketDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [attachmentPreview, setAttachmentPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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
    const q = query(collection(db, 'supportTickets'), where('userId', '==', uid));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SupportTicketDoc, 'id'>),
    }));
    list.sort((a, b) => {
      const ta = a.createdAt ? new Date(formatDate(a.createdAt)).getTime() : 0;
      const tb = b.createdAt ? new Date(formatDate(b.createdAt)).getTime() : 0;
      return tb - ta;
    });
    return list;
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

      await addDoc(collection(db, 'supportTickets'), {
        userId: user.uid,
        userEmail: user.email || '',
        subject: cleanSubject,
        message: cleanMessage,
        attachmentUrl: finalAttachmentUrl,
        attachmentName: attachedFile ? attachedFile.name : null,
        status: 'Open',
        adminReply: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSubject('');
      setMessage('');
      setAttachedFile(null);
      setUploadedUrl(null);
      setAttachmentPreview(null);
      setSuccessMsg('Support ticket submitted successfully with attachment.');
      const updated = await fetchTickets(user.uid);
      setTickets(updated);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to submit support ticket.');
    } finally {
      setSubmitting(false);
      setUploadingAttachment(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-white">Support Tickets</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Create a support request, track status updates, and view Admin replies.
        </p>
      </div>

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
                    <Loader2 className="w-3 h-3 animate-spin" /> Uploading ({uploadProgress}%)...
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
            <Loader2 className="w-4 h-4 animate-spin" />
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

                {ticket.adminReply && (
                  <div className="mt-3 p-4 rounded-xl bg-slate-950/90 border border-indigo-500/30 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Admin Reply</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200">{ticket.adminReply}</p>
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
