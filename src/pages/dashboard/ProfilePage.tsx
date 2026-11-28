import React, { useState } from 'react';
import { ShieldCheck, Mail, Calendar, User as UserIcon, Lock, Camera, Loader2 } from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { db, auth } from '../../lib/firebase';
import { uploadFileToSupabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../lib/formatters';

export const ProfilePage: React.FC = () => {
  const { user, userProfile, refreshProfile } = useAuth();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload an image file.');
      return;
    }

    setUploadingAvatar(true);
    setStatusMessage(null);
    try {
      const res = await uploadFileToSupabase(file, 'vault-assets', 'avatars');
      if (res.url) {
        // 1. Update Firebase Auth profile
        if (auth.currentUser) {
          await updateProfile(auth.currentUser, { photoURL: res.url });
        }

        // 2. Update Firestore user doc
        await updateDoc(doc(db, 'users', user.uid), {
          photoURL: res.url,
          updatedAt: serverTimestamp(),
        });

        // 3. Refresh profile state
        await refreshProfile();
        setStatusMessage('Profile photo updated via Supabase Storage!');
      }
    } catch (err: any) {
      alert('Avatar upload error: ' + err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const creationDate =
    userProfile?.createdAt
      ? formatDate(userProfile.createdAt)
      : user?.metadata?.creationTime
      ? formatDate(user.metadata.creationTime)
      : '—';

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">My Profile</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Your protected Google account identity and VAULT PANEL profile details.
        </p>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
          {statusMessage}
        </div>
      )}

      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row items-center gap-5 pb-6 border-b border-slate-800">
          <div className="relative group">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profile'}
                className="w-20 h-20 rounded-2xl border-2 border-cyan-400 shadow-lg object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-indigo-600/30 border-2 border-indigo-400 flex items-center justify-center text-3xl font-bold text-white">
                {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
              </div>
            )}

            <label className="absolute inset-0 rounded-2xl bg-slate-950/70 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white cursor-pointer transition-opacity text-[10px] font-semibold">
              {uploadingAvatar ? (
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
              ) : (
                <>
                  <Camera className="w-5 h-5 text-cyan-400 mb-0.5" />
                  <span>Change</span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                disabled={uploadingAvatar}
                className="hidden"
              />
            </label>
          </div>

          <div className="text-center sm:text-left">
            <h3 className="text-xl font-bold text-white">
              {user?.displayName || userProfile?.displayName || 'VAULT PANEL Member'}
            </h3>
            <p className="text-sm text-cyan-300 font-mono">{user?.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Google Account
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <UserIcon className="w-3.5 h-3.5 text-indigo-400" />
              <span>Full Name</span>
            </div>
            <div className="font-semibold text-white">
              {user?.displayName || userProfile?.displayName || '—'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              <span>Email Address</span>
            </div>
            <div className="font-semibold text-white truncate">{user?.email || '—'}</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>Account Creation Date</span>
            </div>
            <div className="font-semibold text-white">{creationDate}</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              <span>Account Status</span>
            </div>
            <div className="font-semibold text-emerald-400 capitalize">
              {userProfile?.status || 'active'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
