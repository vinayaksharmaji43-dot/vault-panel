import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Wallet, ClipboardList, Receipt, LayoutGrid } from 'lucide-react';

interface MobileBottomNavProps {
  moreOpen: boolean;
  onOpenMore: () => void;
  moreButtonRef: React.RefObject<HTMLButtonElement | null>;
}

const MORE_EXCLUSIVE_PREFIXES = [
  '/dashboard/services',
  '/dashboard/new-order',
  '/dashboard/apps-otp',
  '/dashboard/support',
  '/dashboard/notifications',
  '/dashboard/profile',
  '/dashboard/settings',
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  moreOpen,
  onOpenMore,
  moreButtonRef,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;

  const isHomeActive = !moreOpen && (path === '/dashboard' || path === '/dashboard/');
  const isAddFundsActive = !moreOpen && path.startsWith('/dashboard/wallet');
  const isOrdersActive = !moreOpen && path.startsWith('/dashboard/orders');
  const isHistoryActive = !moreOpen && path.startsWith('/dashboard/transactions');
  const isMoreActive =
    moreOpen || MORE_EXCLUSIVE_PREFIXES.some((prefix) => path.startsWith(prefix));

  const navItems = [
    {
      key: 'home',
      label: 'Home',
      icon: Home,
      active: isHomeActive,
      onClick: () => navigate('/dashboard'),
    },
    {
      key: 'add-funds',
      label: 'Add Funds',
      icon: Wallet,
      active: isAddFundsActive,
      onClick: () => navigate('/dashboard/wallet?addFunds=true'),
    },
    {
      key: 'my-orders',
      label: 'My Orders',
      icon: ClipboardList,
      active: isOrdersActive,
      onClick: () => navigate('/dashboard/orders'),
    },
    {
      key: 'history',
      label: 'History',
      icon: Receipt,
      active: isHistoryActive,
      onClick: () => navigate('/dashboard/transactions'),
    },
  ] as const;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#040a1a]/95 backdrop-blur-xl border-t border-blue-500/25 shadow-[0_-8px_32px_-10px_rgba(37,99,235,0.3)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 items-stretch h-[62px] max-w-xl mx-auto px-1">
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
                  item.active ? 'w-8 opacity-100' : 'w-0 opacity-0'
                }`}
              />

              <span
                className={`flex items-center justify-center w-8 h-7 rounded-lg transition-all duration-200 ${
                  item.active
                    ? 'bg-blue-500/15 -translate-y-0.5 scale-105 text-blue-400'
                    : 'text-slate-400'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
              </span>

              <span
                className={`text-[10.5px] leading-none tracking-tight truncate max-w-full px-0.5 transition-colors duration-200 ${
                  item.active ? 'font-bold text-blue-300' : 'font-medium text-slate-400'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}

        {/* 5. More Button */}
        <button
          ref={moreButtonRef}
          type="button"
          onClick={onOpenMore}
          aria-expanded={moreOpen}
          aria-controls="mobile-more-drawer"
          aria-haspopup="dialog"
          className={`relative flex flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 cursor-pointer active:scale-95 ${
            isMoreActive ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`absolute top-0.5 h-[3px] rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-200 ${
              isMoreActive ? 'w-8 opacity-100' : 'w-0 opacity-0'
            }`}
          />
          <span
            className={`flex items-center justify-center w-8 h-7 rounded-lg transition-all duration-200 ${
              isMoreActive
                ? 'bg-blue-500/15 -translate-y-0.5 scale-105 text-blue-400'
                : 'text-slate-400'
            }`}
          >
            <LayoutGrid className="w-[18px] h-[18px]" />
          </span>
          <span
            className={`text-[10.5px] leading-none tracking-tight transition-colors duration-200 ${
              isMoreActive ? 'font-bold text-blue-300' : 'font-medium text-slate-400'
            }`}
          >
            More
          </span>
        </button>
      </div>
    </nav>
  );
};
