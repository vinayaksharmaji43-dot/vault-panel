import React from 'react';

interface VaultBrandIconProps {
  className?: string;
  imageClassName?: string;
  fullFrame?: boolean;
}

export const VaultBrandIcon: React.FC<VaultBrandIconProps> = ({
  className = 'w-10 h-10',
  imageClassName = '',
  fullFrame = false,
}) => {
  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-slate-950 border border-cyan-400/40 shadow-md shadow-cyan-500/20 shrink-0 ${className}`}
    >
      <img
        src="/vault-logo.jpg"
        alt="Vault Panel Logo"
        className={`w-full h-full object-cover ${
          fullFrame ? 'object-center' : 'object-[50%_26%] scale-[1.48]'
        } ${imageClassName}`}
      />
    </div>
  );
};
