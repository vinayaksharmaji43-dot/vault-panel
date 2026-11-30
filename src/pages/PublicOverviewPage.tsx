import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Hero } from '../components/Hero';
import { StatsBanner } from '../components/StatsBanner';
import { Features } from '../components/Features';
import { HowItWorks } from '../components/HowItWorks';
import { ServicesPreview } from '../components/ServicesPreview';
import { AboutSection } from '../components/AboutSection';
import { Footer } from '../components/Footer';
import { AuthModal } from '../components/AuthModal';
import { ContactModal } from '../components/ContactModal';
import { LegalModal } from '../components/LegalModal';
import { useAuth } from '../context/AuthContext';
import { checkRedirectResult } from '../lib/firebase';

export const PublicOverviewPage: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Handle returning from a direct Google redirect sign-in
  useEffect(() => {
    let mounted = true;
    checkRedirectResult()
      .then((result) => {
        if (mounted && result?.user) {
          navigate('/dashboard', { replace: true });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [navigate]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalType, setLegalType] = useState<'privacy' | 'terms'>('privacy');

  const handleOpenLogin = () => {
    if (user) {
      navigate('/dashboard');
      return;
    }
    setAuthMode('login');
    setAuthModalOpen(true);
  };

  const handleOpenGetStarted = () => {
    if (user) {
      navigate('/dashboard');
      return;
    }
    setAuthMode('register');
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* Top Navbar */}
      <Navbar
        onOpenLogin={handleOpenLogin}
        onOpenGetStarted={handleOpenGetStarted}
        currentUser={user}
        onSignOut={logout}
      />

      {/* Main Content Sections */}
      <main className="flex-1">
        {/* Hero Section */}
        <Hero
          onOpenLogin={handleOpenLogin}
          onExploreHowItWorks={handleExploreHowItWorks}
        />

        {/* Stats Strip */}
        <StatsBanner />

        {/* Features Section (3 main cards) */}
        <Features onLearnMore={handleExploreHowItWorks} />

        {/* How It Works Section (3-step flow) */}
        <HowItWorks onStartStep={handleStartStep} />

        {/* Services Category Preview */}
        <ServicesPreview onOpenGetStarted={handleOpenGetStarted} />

        {/* About Vault Panel */}
        <AboutSection onOpenContact={() => setContactModalOpen(true)} />
      </main>

      {/* Footer */}
      <Footer
        onOpenPrivacy={handleOpenPrivacy}
        onOpenTerms={handleOpenTerms}
        onOpenContact={() => setContactModalOpen(true)}
      />

      {/* Interactive Modals */}
      <AuthModal
        key={`${authMode}-${authModalOpen}`}
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authMode}
        currentUser={user}
      />

      <ContactModal
        isOpen={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
      />

      <LegalModal
        isOpen={legalModalOpen}
        onClose={() => setLegalModalOpen(false)}
        type={legalType}
      />
    </div>
  );
};
