import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { SquareMorphLoader } from './SquareMorphLoader';
import { useAuth } from '../context/AuthContext';
import { auth } from '../lib/firebase';

export const AuthLoadingScreen: React.FC = () => (
  <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
    <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-0.5 shadow-xl shadow-indigo-600/30 mb-4">
      <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
        <Shield className="w-7 h-7 text-cyan-400" />
      </div>
    </div>
    <div className="flex items-center gap-3 text-sm font-semibold text-slate-200">
      <SquareMorphLoader className="w-4 h-4 text-cyan-400" label="Verifying session" />
      <span>Verifying your VAULT PANEL session...</span>
    </div>
  </div>
);

export const ProtectedRoute: React.FC = () => {
  const { user, loading, needsRegistration, checkingRegistration } = useAuth();
  const location = useLocation();

  if (loading || checkingRegistration || (!user && auth.currentUser)) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (needsRegistration) {
    return <Navigate to="/complete-registration" replace state={{ from: location }} />;
  }

  return <Outlet />;
};
