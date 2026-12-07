import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, ArrowRight, LogIn, Sparkles, LogOut, ShieldAlert, Rocket } from 'lucide-react';
import type { User } from '../lib/firebase';
import { VaultBrandIcon } from './VaultBrandIcon';

interface NavbarProps {
  onOpenLogin: () => void;
  onOpenGetStarted: () => void;
  onOrderNow?: () => void;
  isRegisteredVisitor?: boolean;
  currentUser: User | null;
  onSignOut: () => void;
  topBannerVisible?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenLogin,
  onOpenGetStarted,
  onOrderNow,
  isRegisteredVisitor = false,
  currentUser,
  onSignOut,
  topBannerVisible = false,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks: Array<{ label: string; href?: string; to?: string }> = [
    { label: 'Home', href: '#home' },
    { label: 'Services', href: '#services' },
    { label: 'How It Works', href: '#how-it-works' },
    { label: 'About', href: '#about' },
  ];

  const handleNavClick = (link: { href?: string; to?: string }) => {
    setMobileMenuOpen(false);
    if (link.to) {
      navigate(link.to);
      return;
    }
    if (link.href) {
      if (location.pathname !== '/') {
        navigate(`/${link.href}`);
        return;
      }
      const element = document.querySelector(link.href);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <header
      className={`fixed left-0 right-0 z-40 transition-all duration-300 ${
        topBannerVisible ? 'top-11 sm:top-10' : 'top-0'
      } ${
        isScrolled
          ? 'bg-slate-950/85 backdrop-blur-md border-b border-slate-800/80 py-3 shadow-lg shadow-black/20'
          : 'bg-transparent py-5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          {/* Logo & Brand */}
          <Link
            to="/"
            className="flex items-center gap-3 group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
          >
            <VaultBrandIcon
              className="w-10 h-10 group-hover:border-cyan-300/70 transition-all duration-300"
              imageClassName="transition-transform group-hover:scale-[1.58] duration-200"
            />
            <div className="flex flex-col">
              <span className="text-xl font-bold tracking-tight text-white flex items-center gap-1.5">
                Vault <span className="bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">Panel</span>
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 -mt-1 hidden sm:block">
                Digital Services Hub
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 rounded-full bg-slate-900/60 border border-slate-800/80 p-1.5 backdrop-blur-sm">
            {navLinks.map((link) => {
              const isActiveRoute = link.to && location.pathname.startsWith(link.to);
              return (
                <a
                  key={link.label}
                  href={link.to || link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick(link);
                  }}
                  className={`px-4 py-2 text-sm font-medium rounded-full transition-all duration-200 ${
                    isActiveRoute
                      ? 'bg-gradient-to-r from-indigo-600/80 to-cyan-600/80 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          {/* Action Buttons */}
          <div className="hidden sm:flex items-center gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2.5">
                {currentUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' && (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 text-white text-xs font-bold shadow-md shadow-amber-600/30 hover:brightness-110 border border-amber-400/40 transition-all duration-200 cursor-pointer animate-pulse"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-200" />
                    <span>Admin Panel</span>
                  </Link>
                )}
                <button
                  onClick={onOpenLogin}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/40 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                >
                  {currentUser.photoURL ? (
                    <img
                      src={currentUser.photoURL}
                      alt={currentUser.displayName || 'User'}
                      className="w-6 h-6 rounded-full border border-cyan-400"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[11px] font-bold">
                      {(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-[140px] truncate">
                    {currentUser.displayName || currentUser.email}
                  </span>
                </button>
                <button
                  onClick={onOrderNow || onOpenLogin}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 rounded-xl shadow-md shadow-indigo-600/25 transition-all cursor-pointer"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>Order Now</span>
                </button>
                <button
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800 rounded-xl transition-colors cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={onOpenLogin}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-200 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 rounded-xl transition-all duration-200 cursor-pointer"
                >
                  <LogIn className="w-4 h-4 text-slate-400" />
                  <span>Login</span>
                </button>

                <button
                  onClick={isRegisteredVisitor ? (onOrderNow || onOpenLogin) : onOpenGetStarted}
                  className="relative group inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 rounded-xl shadow-md shadow-indigo-600/25 hover:shadow-indigo-500/40 transition-all duration-200 cursor-pointer overflow-hidden"
                >
                  <span className="relative z-10 flex items-center gap-1.5">
                    {isRegisteredVisitor ? (
                      <>
                        <Rocket className="w-4 h-4" />
                        <span>Order Now</span>
                      </>
                    ) : (
                      <>
                        <span>Get Started</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                      </>
                    )}
                  </span>
                  <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-200" />
                </button>
              </>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="flex md:hidden items-center gap-2">
            {currentUser ? (
              <Link
                to="/dashboard/services"
                className="px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-cyan-600 rounded-lg sm:hidden shadow-md inline-flex items-center gap-1"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>Order Now</span>
              </Link>
            ) : (
              <button
                onClick={onOpenLogin}
                className="px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white bg-slate-900 border border-slate-700 rounded-lg sm:hidden cursor-pointer"
              >
                Login
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800 transition-colors"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-slate-800 bg-slate-950/95 backdrop-blur-xl px-4 pt-3 pb-6 space-y-3 mt-3 animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="flex flex-col space-y-1">
            {navLinks.map((link) => (
              <a
                key={link.label}
                href={link.to || link.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavClick(link);
                }}
                className="px-3 py-2.5 rounded-lg text-base font-medium text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
              >
                {link.label}
              </a>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-800 flex flex-col gap-2">
            {currentUser && currentUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' && (
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 rounded-xl shadow-md shadow-amber-600/30 border border-amber-400/40"
              >
                <ShieldAlert className="w-4 h-4 text-amber-200" />
                <span>Open Admin Panel</span>
              </Link>
            )}
            {currentUser ? (
              <>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    (onOrderNow || onOpenLogin)();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-indigo-600 to-cyan-600 rounded-xl shadow-md shadow-indigo-600/30"
                >
                  <Rocket className="w-4 h-4" />
                  <span>Order Now</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl"
                >
                  <LogOut className="w-4 h-4 text-slate-400" />
                  <span>Sign Out ({currentUser.email})</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLogin();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-xl"
                >
                  <LogIn className="w-4 h-4 text-slate-400" />
                  <span>Login to Your Account</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    (isRegisteredVisitor ? (onOrderNow || onOpenLogin) : onOpenGetStarted)();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-cyan-600 rounded-xl shadow-md shadow-indigo-600/30"
                >
                  {isRegisteredVisitor ? <Rocket className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                  <span>{isRegisteredVisitor ? 'Order Now' : 'Get Started'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
