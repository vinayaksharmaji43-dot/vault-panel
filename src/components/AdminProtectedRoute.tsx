import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { SquareMorphLoader } from './SquareMorphLoader';
import { useAuth } from '../context/AuthContext';

const ADMIN_ROLES = ['admin', 'super_admin', 'support'];
export const ADMIN_EMAILS = ['vinayaksharmaji43@gmail.com'];

export const AdminLoadingScreen: React.FC = () => (
  <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
    <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-rose-600 via-orange-500 to-amber-400 p-0.5 shadow-xl shadow-rose-600/30 mb-4">
      <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
        <Shield className="w-7 h-7 text-amber-400" />
      </div>
    </div>
    <div className="flex items-center gap-3 text-sm font-semibold text-slate-200">
      <SquareMorphLoader className="w-4 h-4 text-amber-400" label="Verifying Admin Access" />
      <span>Verifying Admin Access...</span>
    </div>
  </div>
);

export const AdminProtectedRoute: React.FC = () => {
  const { user, userProfile, loading } = useAuth();
  const location = useLocation();
  const [verifying, setVerifying] = React.useState(true);

  React.useEffect(() => {
    // Give background profile sync a short 800ms window to resolve role
    const timer = setTimeout(() => {
      setVerifying(false);
    }, 800);
    return () => clearTimeout(timer);
  }, [userProfile?.role]);

  if (loading) {
    return <AdminLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const isExplicitAdmin = Boolean(
    user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
  );
  const hasAdminRole = Boolean(
    userProfile && ADMIN_ROLES.includes(userProfile.role)
  );

  if (verifying && !isExplicitAdmin && !hasAdminRole) {
    return <AdminLoadingScreen />;
  }

  if (!isExplicitAdmin && !hasAdminRole) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};
