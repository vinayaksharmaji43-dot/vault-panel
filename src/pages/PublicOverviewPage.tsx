import React, { Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Hero } from '../components/Hero';
import { StatsBanner } from '../components/StatsBanner';
import { Features } from '../components/Features';
import { HowItWorks } from '../components/HowItWorks';
import { ServicesPreview } from '../components/ServicesPreview';
import { AboutSection } from '../components/AboutSection';
import { Footer } from '../components/Footer';
import { AnnouncementTopSlider } from '../components/AnnouncementTopSlider';
import { useAuth } from '../context/AuthContext';
import type { SitePlatformConfig } from '../lib/siteConfigApi';
import { hasRegisteredOnDevice } from '../lib/clientEnv';
import type { SiteAnnouncement } from '../lib/announcementEngine';
import type { LegalPolicyType } from '../data/legalPolicies';
import { lazyWithRetry } from '../lib/lazyWithRetry';

const AuthModal = lazyWithRetry(() =>
  import('../components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const ContactModal = lazyWithRetry(() =>
  import('../components/ContactModal').then((m) => ({ default: m.ContactModal }))
);
const LegalModal = lazyWithRetry(() =>
  import('../components/LegalModal').then((m) => ({ default: m.LegalModal }))
);
const AnnouncementPopupModal = lazyWithRetry(() =>
  import('../components/AnnouncementPopupModal').then((m) => ({ default: m.AnnouncementPopupModal }))
);

export const PublicOverviewPage: React.FC = () => {
  const { user, logout, needsRegistration, checkingRegistration, sessionError } = useAuth();
  const navigate = useNavigate();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalType, setLegalType] = useState<LegalPolicyType>('privacy');
  const [sliderVisible, setSliderVisible] = useState(false);
  const [forcedAnnouncement, setForcedAnnouncement] = useState<SiteAnnouncement | null>(null);
  const [siteConfig, setSiteConfig] = useState<SitePlatformConfig | null>(null);

  useEffect(() => {
    let active = true;
    const loadSiteCfg = async () => {
      try {
        const { fetchSitePlatformConfig } = await import('../lib/siteConfigApi');
        const cfg = await fetchSitePlatformConfig();
        if (active) setSiteConfig(cfg);
      } catch {
        // non-fatal
      }
    };
    void loadSiteCfg();
    const onCfgUpdate = () => void loadSiteCfg();
    window.addEventListener('vault:site-config-updated', onCfgUpdate);
    return () => {
      active = false;
      window.removeEventListener('vault:site-config-updated', onCfgUpdate);
    };
  }, []);

  useEffect(() => {
    if (user && !checkingRegistration) {
      let shouldRedirect = false;
      try {
        shouldRedirect = sessionStorage.getItem('vp_post_login_redirect') === '1';
        if (shouldRedirect) sessionStorage.removeItem('vp_post_login_redirect');
      } catch {}
      if (shouldRedirect) {
        navigate(needsRegistration ? '/complete-registration' : '/dashboard/services', { replace: true });
      }
    }
  }, [user, needsRegistration, checkingRegistration, navigate]);

  useEffect(() => {
    if (sessionError) {
      let shouldOpen = false;
      try {
        shouldOpen = sessionStorage.getItem('vp_open_auth_on_error') === '1';
        if (shouldOpen) sessionStorage.removeItem('vp_open_auth_on_error');
      } catch {}
      if (shouldOpen) {
        setAuthMode('login');
        setAuthModalOpen(true);
      }
    }
  }, [sessionError]);

  const isLoggedIn = Boolean(user && !needsRegistration);
  const isRegisteredVisitor = Boolean(isLoggedIn || hasRegisteredOnDevice());

  const handleOpenLogin = () => {
    if (user) {
      navigate(needsRegistration ? '/complete-registration' : '/dashboard/services');
      return;
    }
    setAuthMode('login');
    setAuthModalOpen(true);
  };

  const handleOrderNow = () => {
    if (user) {
      navigate(needsRegistration ? '/complete-registration' : '/dashboard/services');
      return;
    }
    setAuthMode('login');
    setAuthModalOpen(true);
  };

  const handleOpenGetStarted = () => {
    if (user) {
      navigate(needsRegistration ? '/complete-registration' : '/dashboard/services');
      return;
    }
    setAuthMode(isRegisteredVisitor ? 'login' : 'register');
    setAuthModalOpen(true);
  };

  const handleExploreHowItWorks = () => {
    const el = document.getElementById('how-it-works');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleStartStep = (stepNumber: number) => {
    if (stepNumber === 1) {
      handleOpenLogin();
    } else if (stepNumber === 2) {
      const el = document.getElementById('services');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      const el = document.getElementById('home');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const handleOpenPrivacy = () => {
    setLegalType('privacy');
    setLegalModalOpen(true);
  };

  const handleOpenTerms = () => {
    setLegalType('terms');
    setLegalModalOpen(true);
  };

  const handleOpenRefund = () => {
    setLegalType('refund');
    setLegalModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#05060F] text-white flex flex-col font-sans selection:bg-[#2B3BFF]/35 selection:text-white overflow-x-hidden">
      {/* Website Top Announcement Slider */}
      <div className="fixed top-0 left-0 right-0 z-50">
        <AnnouncementTopSlider
          onVisibilityChange={setSliderVisible}
          onSelectAnnouncement={(ann) => setForcedAnnouncement(ann)}
        />
      </div>

      {/* Top Navbar */}
      <Navbar
        onOpenLogin={handleOpenLogin}
        onOpenGetStarted={handleOpenGetStarted}
        onOrderNow={handleOrderNow}
        isRegisteredVisitor={isRegisteredVisitor}
        currentUser={user}
        onSignOut={logout}
        topBannerVisible={sliderVisible}
      />

      {/* Main Content Sections */}
      <main className={`flex-1 ${sliderVisible ? 'pt-11 sm:pt-10' : ''}`}>
        {/* Hero Section */}
        <Hero
          onOpenLogin={handleOpenLogin}
          onOpenRegister={handleOpenGetStarted}
          onExploreHowItWorks={handleExploreHowItWorks}
          onOrderNow={handleOrderNow}
          onOpenDashboard={() => navigate('/dashboard')}
          isLoggedIn={isLoggedIn}
          isRegisteredVisitor={isRegisteredVisitor}
        />

        {/* Stats Strip */}
        <StatsBanner />

        {/* Features Section (3 main cards) */}
        <Features onLearnMore={handleExploreHowItWorks} />

        {/* How It Works Section (3-step flow) */}
        <HowItWorks onStartStep={handleStartStep} />

        {/* Services Category Preview */}
        <ServicesPreview
          onOpenGetStarted={handleOpenGetStarted}
          onOrderNow={handleOrderNow}
          isRegisteredVisitor={isRegisteredVisitor}
        />

        {/* About Vault Panel */}
        <AboutSection
          onOpenContact={() => setContactModalOpen(true)}
          siteConfig={siteConfig}
        />
      </main>

      {/* Footer */}
      <Footer
        onOpenPrivacy={handleOpenPrivacy}
        onOpenTerms={handleOpenTerms}
        onOpenRefund={handleOpenRefund}
        onOpenContact={() => setContactModalOpen(true)}
        siteConfig={siteConfig}
      />

      {/* Interactive Modals (lazy-loaded on demand) */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            key={`${authMode}-${authModalOpen}`}
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            initialMode={authMode}
            currentUser={user}
          />
        </Suspense>
      )}

      {contactModalOpen && (
        <Suspense fallback={null}>
          <ContactModal
            isOpen={contactModalOpen}
            onClose={() => setContactModalOpen(false)}
            siteConfig={siteConfig}
          />
        </Suspense>
      )}

      {legalModalOpen && (
        <Suspense fallback={null}>
          <LegalModal
            key={`${legalType}-${legalModalOpen}`}
            isOpen={legalModalOpen}
            onClose={() => setLegalModalOpen(false)}
            type={legalType}
            siteConfig={siteConfig}
          />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <AnnouncementPopupModal
          forcedAnnouncement={forcedAnnouncement}
          onCloseForced={() => setForcedAnnouncement(null)}
        />
      </Suspense>
    </div>
  );
};
