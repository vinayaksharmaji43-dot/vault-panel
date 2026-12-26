import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Sparkles,
  X,
} from 'lucide-react';
import type { TutorialPlacement, TutorialStep } from '../../lib/tutorialEngine';

export interface WebsiteTutorialProps {
  isOpen: boolean;
  steps: TutorialStep[];
  isPreview?: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PADDING = 8;
const VIEWPORT_MARGIN = 12;

function isElementVisible(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function findVisibleTutorialTarget(selector: string): HTMLElement | null {
  const trimmed = selector.trim();
  if (!trimmed) return null;
  try {
    const matches = document.querySelectorAll(trimmed);
    for (const node of matches) {
      if (isElementVisible(node)) {
        return node;
      }
    }
  } catch {
    // Invalid CSS selector configured by admin: treat as missing gracefully
    return null;
  }
  return null;
}

export function filterReachableSteps(steps: TutorialStep[]): TutorialStep[] {
  return steps.filter((step) => {
    if (step.enabled === false) return false;
    const sel = (step.selector || '').trim();
    if (!sel || sel === 'body' || step.placement === 'center') return true;
    return findVisibleTutorialTarget(sel) !== null;
  });
}

function computeTooltipPosition(
  targetRect: TargetRect | null,
  tooltipWidth: number,
  tooltipHeight: number,
  preferred: TutorialPlacement = 'auto'
): { top: number; left: number; isCentered: boolean } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!targetRect || preferred === 'center') {
    return {
      top: Math.max(VIEWPORT_MARGIN, (vh - tooltipHeight) / 2),
      left: Math.max(VIEWPORT_MARGIN, (vw - tooltipWidth) / 2),
      isCentered: true,
    };
  }

  const gap = 14;
  const spaceAbove = targetRect.top - VIEWPORT_MARGIN;
  const spaceBelow = vh - (targetRect.top + targetRect.height) - VIEWPORT_MARGIN;
  const spaceLeft = targetRect.left - VIEWPORT_MARGIN;
  const spaceRight = vw - (targetRect.left + targetRect.width) - VIEWPORT_MARGIN;

  let chosen: 'top' | 'bottom' | 'left' | 'right' = 'bottom';

  if (preferred === 'top' && spaceAbove >= tooltipHeight + gap) {
    chosen = 'top';
  } else if (preferred === 'bottom' && spaceBelow >= tooltipHeight + gap) {
    chosen = 'bottom';
  } else if (preferred === 'left' && spaceLeft >= tooltipWidth + gap && vw >= 640) {
    chosen = 'left';
  } else if (preferred === 'right' && spaceRight >= tooltipWidth + gap && vw >= 640) {
    chosen = 'right';
  } else {
    // Auto pick best fit
    if (spaceBelow >= tooltipHeight + gap) {
      chosen = 'bottom';
    } else if (spaceAbove >= tooltipHeight + gap) {
      chosen = 'top';
    } else if (vw >= 640 && spaceRight >= tooltipWidth + gap) {
      chosen = 'right';
    } else if (vw >= 640 && spaceLeft >= tooltipWidth + gap) {
      chosen = 'left';
    } else {
      chosen = spaceBelow >= spaceAbove ? 'bottom' : 'top';
    }
  }

  let top = 0;
  let left = 0;

  if (chosen === 'bottom') {
    top = targetRect.top + targetRect.height + gap;
    left = targetRect.left + targetRect.width / 2 - tooltipWidth / 2;
  } else if (chosen === 'top') {
    top = targetRect.top - tooltipHeight - gap;
    left = targetRect.left + targetRect.width / 2 - tooltipWidth / 2;
  } else if (chosen === 'right') {
    top = targetRect.top + targetRect.height / 2 - tooltipHeight / 2;
    left = targetRect.left + targetRect.width + gap;
  } else {
    top = targetRect.top + targetRect.height / 2 - tooltipHeight / 2;
    left = targetRect.left - tooltipWidth - gap;
  }

  // Clamp strictly inside viewport
  left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - tooltipWidth - VIEWPORT_MARGIN));
  top = Math.max(VIEWPORT_MARGIN, Math.min(top, vh - tooltipHeight - VIEWPORT_MARGIN));

  return { top, left, isCentered: false };
}

export const WebsiteTutorial: React.FC<WebsiteTutorialProps> = ({
  isOpen,
  steps,
  isPreview = false,
  onComplete,
  onSkip,
}) => {
  const [activeSteps, setActiveSteps] = useState<TutorialStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [tooltipSize, setTooltipSize] = useState<{ width: number; height: number }>({
    width: 360,
    height: 230,
  });

  const tooltipRef = useRef<HTMLDivElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);

  // Resolve available steps whenever opened or steps prop changes
  useEffect(() => {
    if (!isOpen) {
      setTargetRect(null);
      return;
    }

    const enabled = steps.filter((s) => s.enabled !== false);
    const reachable = isPreview ? enabled : filterReachableSteps(enabled);
    if (reachable.length === 0) {
      onSkip();
      return;
    }
    setActiveSteps(reachable);
    setStepIndex(0);
  }, [isOpen, steps, isPreview, onSkip]);

  const currentStep = activeSteps[stepIndex] || null;
  const totalSteps = activeSteps.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= totalSteps - 1;

  const measureTarget = useCallback(() => {
    if (!isOpen || !currentStep) return;
    const sel = (currentStep.selector || '').trim();
    if (!sel || sel === 'body' || currentStep.placement === 'center') {
      setTargetRect(null);
      return;
    }

    const el = findVisibleTutorialTarget(sel);
    if (!el) {
      // Element disappeared dynamically; skip safely
      setTargetRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    setTargetRect({
      top: Math.max(4, r.top - PADDING),
      left: Math.max(4, r.left - PADDING),
      width: r.width + PADDING * 2,
      height: r.height + PADDING * 2,
    });
  }, [isOpen, currentStep]);

  // Scroll target into view when step changes
  useEffect(() => {
    if (!isOpen || !currentStep) return;
    const sel = (currentStep.selector || '').trim();
    if (!sel || sel === 'body' || currentStep.placement === 'center') {
      setTargetRect(null);
      return;
    }

    const el = findVisibleTutorialTarget(sel);
    if (!el) {
      if (isPreview) {
        // In admin preview mode, display the step centered instead of skipping
        setTargetRect(null);
        return;
      }
      // Gracefully advance or finish if element is missing
      if (stepIndex < activeSteps.length - 1) {
        setStepIndex((i) => i + 1);
      } else {
        onComplete();
      }
      return;
    }

    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    } catch {
      el.scrollIntoView();
    }

    // Measure immediately and again after smooth scroll settles
    measureTarget();
    const t1 = window.setTimeout(measureTarget, 180);
    const t2 = window.setTimeout(measureTarget, 380);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isOpen, currentStep, stepIndex, activeSteps.length, isPreview, measureTarget, onComplete]);

  // Re-measure on scroll / resize
  useEffect(() => {
    if (!isOpen) return;
    const onUpdate = () => measureTarget();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);
    return () => {
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
    };
  }, [isOpen, measureTarget]);

  // Measure actual tooltip box dimensions
  useEffect(() => {
    if (!isOpen || !tooltipRef.current) return;
    const rect = tooltipRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setTooltipSize((prev) =>
        Math.abs(prev.width - rect.width) > 2 || Math.abs(prev.height - rect.height) > 2
          ? { width: rect.width, height: rect.height }
          : prev
      );
    }
  }, [isOpen, stepIndex, currentStep]);

  // Focus Next/Finish button when tutorial opens
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      nextBtnRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const handleNext = useCallback(() => {
    if (isLast) {
      onComplete();
    } else {
      setStepIndex((i) => Math.min(i + 1, totalSteps - 1));
    }
  }, [isLast, onComplete, totalSteps]);

  const handleBack = useCallback(() => {
    if (!isFirst) {
      setStepIndex((i) => Math.max(0, i - 1));
    }
  }, [isFirst]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onSkip, handleNext, handleBack]);

  const tooltipPos = useMemo(() => {
    if (!isOpen) return { top: 0, left: 0, isCentered: true };
    const maxW = Math.min(380, window.innerWidth - VIEWPORT_MARGIN * 2);
    return computeTooltipPosition(
      targetRect,
      Math.min(tooltipSize.width || maxW, maxW),
      tooltipSize.height || 230,
      currentStep?.placement || 'auto'
    );
  }, [isOpen, targetRect, tooltipSize, currentStep?.placement]);

  if (!isOpen || !currentStep || totalSteps === 0) return null;

  const progressPercent = Math.round(((stepIndex + 1) / totalSteps) * 100);

  return createPortal(
    <div
      className="fixed inset-0 z-[100]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="website-tutorial-title"
      aria-describedby="website-tutorial-desc"
    >
      {/* Click-blocker backdrop (transparent when spotlight cutout provides the dark overlay) */}
      <div
        className={`fixed inset-0 transition-opacity duration-300 ${
          targetRect ? 'bg-transparent' : 'bg-slate-950/80 backdrop-blur-sm'
        }`}
        onClick={(e) => e.stopPropagation()}
      />

      {/* Spotlight Cutout Ring */}
      {targetRect && (
        <div
          aria-hidden="true"
          style={{
            top: `${targetRect.top}px`,
            left: `${targetRect.left}px`,
            width: `${targetRect.width}px`,
            height: `${targetRect.height}px`,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.78)',
          }}
          className="fixed rounded-2xl pointer-events-none transition-all duration-300 ease-out ring-2 ring-cyan-400/90 shadow-[0_0_28px_rgba(34,211,238,0.45)]"
        />
      )}

      {/* Floating Tooltip Card */}
      <div
        ref={tooltipRef}
        style={{
          top: `${tooltipPos.top}px`,
          left: `${tooltipPos.left}px`,
          width: 'min(380px, calc(100vw - 24px))',
        }}
        className="fixed z-[101] rounded-2xl p-[1px] bg-gradient-to-br from-cyan-400/60 via-blue-500/45 to-indigo-500/60 shadow-[0_24px_60px_-12px_rgba(2,6,23,0.95)] transition-all duration-300 ease-out animate-fade-in"
      >
        <div className="rounded-[15px] bg-slate-950/95 backdrop-blur-2xl p-4 sm:p-5 space-y-4">
          {/* Header: Badge, Step Counter, Close */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[11px] font-bold text-cyan-300">
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>{isPreview ? 'Preview Guide' : 'Website Guide'}</span>
              </span>
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                {stepIndex + 1} of {totalSteps}
              </span>
            </div>

            <button
              type="button"
              onClick={onSkip}
              aria-label="Close tutorial"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/90 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-1.5 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-400 transition-all duration-300 ease-out"
            />
          </div>

          {/* Title & Description */}
          <div className="space-y-1.5">
            <h3
              id="website-tutorial-title"
              className="text-base sm:text-lg font-extrabold text-white leading-snug"
            >
              {currentStep.title}
            </h3>
            <p
              id="website-tutorial-desc"
              className="text-xs sm:text-sm text-slate-300 leading-relaxed"
            >
              {currentStep.description}
            </p>
            {isPreview && currentStep.selector && !targetRect && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-[11px] font-mono text-cyan-300 truncate">
                Target: {currentStep.selector}
              </div>
            )}
          </div>

          {/* Footer Navigation */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onSkip}
              className="text-xs font-semibold text-slate-400 hover:text-slate-200 px-2 py-1.5 rounded-lg hover:bg-slate-900 transition-colors cursor-pointer"
            >
              Skip Tutorial
            </button>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 transition-all cursor-pointer active:scale-95"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}

              <button
                ref={nextBtnRef}
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-xs font-bold text-white shadow-lg shadow-blue-600/30 transition-all cursor-pointer active:scale-95"
              >
                {isLast ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Finish</span>
                  </>
                ) : (
                  <>
                    <span>Next</span>
                    {isFirst ? (
                      <Sparkles className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
