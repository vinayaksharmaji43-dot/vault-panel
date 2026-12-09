import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, ArrowRight, LogIn, Sparkles, LogOut, ShieldAlert, Rocket } from 'lucide-react';
import type { User } from '../lib/firebase';
import { VaultBrandIcon } from './VaultBrandIcon';
import { LiquidButton } from './LiquidButton';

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
  const [activeSection, setActiveSection] = useState<string>('#home');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
      const sections = ['#about', '#services', '#how-it-works', '#home'];
      const offset = window.scrollY + 140;
      for (const id of sections) {
        const el = document.querySelector(id) as HTMLElement | null;
        if (el && offset >= el.offsetTop) {
          setActiveSection(id);
          break;
        }
      }
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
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
      setActiveSection(link.href);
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
          ? 'bg-[#05060F]/80 backdrop-blur-xl border-b border-[#2B3BFF]/25 py-3 shadow-[0_12px_36px_-16px_rgba(43,59,255,0.4)]'
          : 'bg-[#05060F]/35 backdrop-blur-md border-b border-transparent py-4 sm:py-5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          {/* Logo & Brand */}
          <Link
            to="/"
            className="flex items-center gap-3 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5265FF] rounded-lg"
          >
            <VaultBrandIcon
              className="w-10 h-10 group-hover:border-[#7185FF]/70 transition-all duration-300"
              imageClassName="transition-transform group-hover:scale-[1.58] duration-200"
            />
            <div className="flex flex-col">
              <span className="text-xl font-bold tracking-tight text-white flex items-center gap-1.5">
                Vault{' '}
                <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-white bg-clip-text text-transparent">
                  Panel
                </span>
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#A1A1B5] -mt-1 hidden sm:block">
                Digital Services Hub
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 rounded-full bg-[#0B0D1A]/85 border border-[#2B3BFF]/25 p-1.5 backdrop-blur-md shadow-[0_0_24px_-10px_rgba(43,59,255,0.45)]"
          >
            {navLinks.map((link) => {
              const isActive =
                (link.to && location.pathname.startsWith(link.to)) ||
                (link.href && location.pathname === '/' && activeSection === link.href);
              return (
                <a
                  key={link.label}
                  href={link.to || link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick(link);
                  }}
                  className={`relative px-4 py-2 text-sm font-medium rounded-full transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-[#2B3BFF] to-[#5265FF] text-white shadow-[0_6px_20px_-6px_rgba(43,59,255,0.75)]'
                      : 'text-white/90 hover:text-white hover:bg-[#2B3BFF]/15'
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
                  type="button"
                  onClick={onOpenLogin}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0B0D1A]/90 border border-[#2B3BFF]/25 hover:border-[#7185FF]/60 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  {currentUser.photoURL ? (
                    <img
                      src={currentUser.photoURL}
                      alt={currentUser.displayName || 'User'}
                      className="w-6 h-6 rounded-full border border-[#7185FF]"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-[#2B3BFF] text-white flex items-center justify-center text-[11px] font-bold">
                      {(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-[140px] truncate">
                    {currentUser.displayName || currentUser.email}
                  </span>
                </button>
                <LiquidButton
                  variant="primary"
                  onClick={onOrderNow || onOpenLogin}
                  className="px-3.5 py-2 text-xs font-bold rounded-xl"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>Order Now</span>
                </LiquidButton>
                <LiquidButton
                  variant="secondary"
                  onClick={onSignOut}
                  className="px-3 py-2 text-xs font-semibold rounded-xl text-[#A1A1B5] hover:text-white"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </LiquidButton>
              </div>
            ) : (
              <>
                <LiquidButton
                  variant="secondary"
                  onClick={onOpenLogin}
                  className="px-4 py-2 text-sm font-semibold rounded-xl"
                >
                  <LogIn className="w-4 h-4 text-[#7185FF]" />
                  <span>Login</span>
                </LiquidButton>

                <LiquidButton
                  variant="primary"
                  onClick={isRegisteredVisitor ? (onOrderNow || onOpenLogin) : onOpenGetStarted}
                  className="group px-4 py-2 text-sm font-semibold rounded-xl"
                >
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
                </LiquidButton>
              </>
            )}
          </div>

          {/* Mobile menu button */}
          <div className="flex md:hidden items-center gap-2">
            {currentUser ? (
              <Link
                to="/dashboard/services"
                className="px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#2B3BFF] to-[#5265FF] rounded-lg sm:hidden shadow-[0_6px_18px_-4px_rgba(43,59,255,0.65)] inline-flex items-center gap-1"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>Order Now</span>
              </Link>
            ) : (
              <LiquidButton
                variant="secondary"
                onClick={onOpenLogin}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg sm:hidden"
              >
                Login
              </LiquidButton>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl text-[#A1A1B5] hover:text-white hover:bg-[#0B0D1A] border border-[#2B3BFF]/25 transition-colors cursor-pointer"
              aria-label="Toggle navigation"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-[#2B3BFF]/25 bg-[#05060F]/95 backdrop-blur-xl px-4 pt-3 pb-6 space-y-3 mt-3 animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="flex flex-col space-y-1">
            {navLinks.map((link) => {
              const isActive =
                (link.to && location.pathname.startsWith(link.to)) ||
                (link.href && location.pathname === '/' && activeSection === link.href);
              return (
                <a
                  key={link.label}
                  href={link.to || link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick(link);
                  }}
                  className={`px-3 py-2.5 rounded-xl text-base font-medium transition-colors flex items-center justify-between ${
                    isActive
                      ? 'bg-[#2B3BFF]/20 text-white border border-[#2B3BFF]/40'
                      : 'text-white/90 hover:text-white hover:bg-[#0B0D1A]'
                  }`}
                >
                  <span>{link.label}</span>
                  {isActive && <span className="w-2 h-2 rounded-full bg-[#5265FF]" />}
                </a>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#2B3BFF]/20 flex flex-col gap-2">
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
                <LiquidButton
                  variant="primary"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    (onOrderNow || onOpenLogin)();
                  }}
                  className="w-full px-4 py-2.5 text-sm font-bold rounded-xl"
                >
                  <Rocket className="w-4 h-4" />
                  <span>Order Now</span>
                </LiquidButton>
                <LiquidButton
                  variant="secondary"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2.5 text-sm font-semibold rounded-xl"
                >
                  <LogOut className="w-4 h-4 text-[#A1A1B5]" />
                  <span>Sign Out ({currentUser.email})</span>
                </LiquidButton>
              </>
            ) : (
              <>
                <LiquidButton
                  variant="secondary"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLogin();
                  }}
                  className="w-full px-4 py-2.5 text-sm font-semibold rounded-xl"
                >
                  <LogIn className="w-4 h-4 text-[#7185FF]" />
                  <span>Login to Your Account</span>
                </LiquidButton>
                <LiquidButton
                  variant="primary"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    (isRegisteredVisitor ? (onOrderNow || onOpenLogin) : onOpenGetStarted)();
                  }}
                  className="w-full px-4 py-2.5 text-sm font-semibold rounded-xl"
                >
                  {isRegisteredVisitor ? <Rocket className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                  <span>{isRegisteredVisitor ? 'Order Now' : 'Get Started'}</span>
                </LiquidButton>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
