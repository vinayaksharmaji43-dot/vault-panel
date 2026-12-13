import React from 'react';

interface SquareMorphLoaderProps {
  className?: string;
  label?: string;
}

/**
 * Reusable Square Morph loading indicator.
 * Inherits color via `currentColor` so Tailwind `text-*` utilities work seamlessly.
 */
export const SquareMorphLoader: React.FC<SquareMorphLoaderProps> = ({
  className = 'w-4 h-4',
  label = 'Loading',
}) => {
  return (
    <span
      role="status"
      aria-label={label}
      className={`relative inline-flex items-center justify-center shrink-0 align-middle ${className}`}
    >
      <span className="square-morph-outer absolute inset-0 border-2 border-current" />
      <span className="square-morph-inner w-full h-full bg-current" />
    </span>
  );
};
