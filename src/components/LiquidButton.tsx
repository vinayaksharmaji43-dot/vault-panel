import React, { useEffect, useRef, useState } from 'react';

interface LiquidButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  children: React.ReactNode;
}

/**
 * Reusable Electric Indigo button with a bottom-up liquid wave fill animation
 * on pointer press, click, and keyboard activation.
 */
export const LiquidButton: React.FC<LiquidButtonProps> = ({
  variant = 'primary',
  className = '',
  children,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onKeyDown,
  onKeyUp,
  onBlur,
  onClick,
  type = 'button',
  ...rest
}) => {
  const [isPressed, setIsPressed] = useState(false);
  const [isPulsing, setIsPulsing] = useState(false);
  const pressStartRef = useRef<number>(0);
  const pulseTimerRef = useRef<number | null>(null);
  const suppressClickPulseRef = useRef(false);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const triggerPulse = (durationMs = 500) => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    setIsPulsing(true);
    pulseTimerRef.current = window.setTimeout(() => {
      setIsPulsing(false);
      pulseTimerRef.current = null;
    }, durationMs);
  };

  const handlePressStart = () => {
    pressStartRef.current = Date.now();
    suppressClickPulseRef.current = false;
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    setIsPulsing(false);
    setIsPressed(true);
  };

  const handlePressEnd = (shouldPulseIfQuick: boolean) => {
    const elapsed = Date.now() - pressStartRef.current;
    setIsPressed(false);
    if (elapsed >= 480) {
      suppressClickPulseRef.current = true;
    } else if (shouldPulseIfQuick) {
      suppressClickPulseRef.current = true;
      triggerPulse(Math.max(220, 500 - elapsed));
    }
  };

  const isFilling = isPressed || isPulsing;
  const variantClass =
    variant === 'primary' ? 'lp-liquid-btn-primary' : 'lp-liquid-btn-secondary';

  return (
    <button
      type={type}
      data-pressed={isPressed ? 'true' : 'false'}
      data-filling={isFilling ? 'true' : 'false'}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' || e.button === 0) {
          handlePressStart();
        }
        onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        handlePressEnd(true);
        onPointerUp?.(e);
      }}
      onPointerCancel={(e) => {
        setIsPressed(false);
        onPointerCancel?.(e);
      }}
      onPointerLeave={(e) => {
        if (isPressed) setIsPressed(false);
        onPointerLeave?.(e);
      }}
      onKeyDown={(e) => {
        if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) {
          handlePressStart();
        }
        onKeyDown?.(e);
      }}
      onKeyUp={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          handlePressEnd(true);
        }
        onKeyUp?.(e);
      }}
      onBlur={(e) => {
        setIsPressed(false);
        onBlur?.(e);
      }}
      onClick={(e) => {
        if (!suppressClickPulseRef.current) {
          triggerPulse(500);
        }
        suppressClickPulseRef.current = false;
        onClick?.(e);
      }}
      className={`lp-liquid-btn ${variantClass} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7185FF] ${className}`}
      {...rest}
    >
      <span className="lp-liquid-wave-wrap" aria-hidden="true">
        <span className="lp-liquid-wave" />
      </span>
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {children}
      </span>
    </button>
  );
};
