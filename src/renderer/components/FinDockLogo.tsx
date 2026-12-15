import React, { useId } from 'react';

interface FinDockLogoProps {
  size?: number;
}

export const FinDockLogo: React.FC<FinDockLogoProps> = ({ size = 30 }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `fdLogoBg-${uid}`;
  const glowId = `fdLogoGlow-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="52%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
        <radialGradient id={glowId} cx="28%" cy="20%" r="68%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${bgId})`} />
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${glowId})`} />
      <line
        x1="16.5"
        y1="34.8"
        x2="47.5"
        y2="16.2"
        stroke="#7dd3fc"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="3 3"
        opacity="0.88"
      />
      <g strokeLinecap="round">
        <line x1="21.5" y1="23" x2="21.5" y2="36.5" stroke="#ffffff" strokeWidth="2.1" />
        <rect x="18.8" y="26.5" width="5.4" height="7.5" rx="1.4" fill="#ffffff" />
        <line x1="32" y1="17.5" x2="32" y2="34.5" stroke="#ffffff" strokeWidth="2.1" />
        <rect x="29.3" y="21" width="5.4" height="10" rx="1.4" fill="#ffffff" />
        <line x1="42.5" y1="11.8" x2="42.5" y2="29" stroke="#ff6b6b" strokeWidth="2.1" />
        <rect x="39.8" y="14.8" width="5.4" height="10.7" rx="1.4" fill="#ff6b6b" />
      </g>
      <path
        d="M15.5 40.5V44.5C15.5 47.3 17.8 49.5 20.5 49.5H43.5C46.2 49.5 48.5 47.3 48.5 44.5V40.5"
        stroke="#f2f8ff"
        strokeWidth="4.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
