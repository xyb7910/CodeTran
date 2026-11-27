import React, { useId } from 'react';

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = 'w-7 h-7' }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `ct-logo-bg-${uid}`;
  const accentId = `ct-logo-accent-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#132038" />
          <stop offset="100%" stopColor="#0B1120" />
        </linearGradient>
        <linearGradient id={accentId} x1="13" y1="10" x2="26" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      <rect
        x="1.25"
        y="1.25"
        width="29.5"
        height="29.5"
        rx="7.25"
        fill={`url(#${bgId})`}
        stroke="#334155"
        strokeWidth="1.25"
      />
      <path
        d="M12.2 10.2L6.6 16L12.2 21.8"
        stroke="#F8FAFC"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="15" cy="16" r="2.1" fill="#38BDF8" />
      <path
        d="M15.4 16H24.2"
        stroke={`url(#${accentId})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M20.2 10.2L25.6 16L20.2 21.8"
        stroke={`url(#${accentId})`}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
