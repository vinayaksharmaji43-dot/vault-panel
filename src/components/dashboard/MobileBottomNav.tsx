import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Layers, Wallet, ClipboardList } from 'lucide-react';

export const MobileBottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;

  const isHomeActive = path === '/dashboard' || path === '/dashboard/';
  const isAllServicesActive = path.startsWith('/dashboard/services');
  const isAddFundsActive = path.startsWith('/dashboard/wallet');
  const isOrdersActive = path.startsWith('/dashboard/orders');

  const navItems = [
    {
      key: 'home',
      label: 'Home',
      icon: Home,
      active: isHomeActive,
      onClick: () => navigate('/dashboard'),
    },
    {
      key: 'all-service',
      label: 'All Service',
      icon: Layers,
      active: isAllServicesActive,
      onClick: () => navigate('/dashboard/services'),
    },
    {
      key: 'add-fund',
      label: 'Add Fund',
      icon: Wallet,
      active: isAddFundsActive,
      onClick: () => navigate('/dashboard/wallet?addFunds=true'),
    },
    {
      key: 'my-order',
      label: 'My Order',
      icon: ClipboardList,
      active: isOrdersActive,
      onClick: () => navigate('/dashboard/orders'),
    },
  ] as const;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#040a1a]/95 backdrop-blur-xl border-t border-blue-500/25 shadow-[0_-8px_32px_-10px_rgba(37,99,235,0.3)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 items-stretch h-[64px] max-w-xl mx-auto px-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 cursor-pointer active:scale-95 ${
                item.active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {/* Top Active Indicator Pill */}
              <span
                className={`absolute top-0.5 h-[3px] rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-200 ${
                  item.active ? 'w-9 opacity-100' : 'w-0 opacity-0'
                }`}
              />

              <span
                className={`flex items-center justify-center w-9 h-7 rounded-lg transition-all duration-200 ${
                  item.active
                    ? 'bg-blue-500/15 -translate-y-0.5 scale-105 text-cyan-300 shadow-inner shadow-blue-500/20'
                    : 'text-slate-400'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
              </span>

              <span
                className={`text-[11px] leading-none tracking-tight truncate max-w-full px-0.5 transition-colors duration-200 ${
                  item.active ? 'font-bold text-cyan-200' : 'font-medium text-slate-400'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
