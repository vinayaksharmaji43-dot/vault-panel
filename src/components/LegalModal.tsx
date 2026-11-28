import React from 'react';
import { X, Shield, FileText } from 'lucide-react';

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'privacy' | 'terms';
}

export const LegalModal: React.FC<LegalModalProps> = ({ isOpen, onClose, type }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-2xl max-h-[85vh] rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl shadow-black/60 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-800">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            {type === 'privacy' ? <Shield className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-xl font-bold text-white">
              {type === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
            </h3>
            <p className="text-xs text-slate-400">Vault Panel Legal & Operational Documentation</p>
          </div>
        </div>

        <div className="overflow-y-auto space-y-4 pr-2 text-xs sm:text-sm text-slate-300 leading-relaxed custom-scrollbar">
          {type === 'privacy' ? (
            <>
              <p>
                <strong>Last Updated: November 2026</strong>
              </p>
              <p>
                At <strong>Vault Panel</strong>, privacy and data discretion are fundamental tenets of our platform architecture. This Privacy Policy details how information is handled across our web application and edge network.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">1. Information We Collect</h4>
              <p>
                Vault Panel requires only basic information necessary to fulfill service management, including authentication emails via Google Firebase Authentication and public profile links required for digital delivery.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">2. Zero Password Policy</h4>
              <p>
                We never request, store, or require your personal account passwords, credentials, or private keys for YouTube, Instagram, Telegram, or any third-party platform. All services are performed strictly through public identifiers.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">3. Storage & Infrastructure</h4>
              <p>
                User records and order logs are secured using Google Cloud Firebase Firestore with strict access control rules. Static content is delivered via Cloudflare edge routing with full TLS 1.3 encryption.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">4. Third-Party Disclosures</h4>
              <p>
                Vault Panel does not sell, lease, or monetize user data to marketing aggregators. Service dispatch logs are processed strictly to calculate order fulfillment metrics.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>Last Updated: November 2026</strong>
              </p>
              <p>
                By visiting or utilizing the services provided by <strong>Vault Panel</strong>, you agree to comply with the terms and operating principles outlined below.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">1. Scope of Public Overview</h4>
              <p>
                This current website interface represents the public overview foundation of Vault Panel. Full user account functionality, wallet balances, and live API dispatch will be unlocked in designated future development phases.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">2. User Responsibility</h4>
              <p>
                Clients agree to ensure that target links submitted for service execution are publicly accessible, unrestricted by age gates or regional privacy blocks, and compliant with common standards of fair use.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">3. Service Execution & Estimates</h4>
              <p>
                Speed metrics, delivery duration, and retention estimates reflect standard operational benchmarks. While our automated dispatch processes strive for optimal delivery, external social network algorithm updates may occasionally influence throughput.
              </p>

              <h4 className="text-white font-bold text-sm pt-2">4. Platform Integrity</h4>
              <p>
                Any attempt to reverse engineer, disrupt edge endpoints, or exploit our infrastructure is strictly prohibited.
              </p>
            </>
          )}
        </div>

        <div className="pt-4 mt-4 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            I Understand
          </button>
        </div>
      </div>
    </div>
  );
};
