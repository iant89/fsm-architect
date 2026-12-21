import type { ReactNode } from 'react';
import type { NodeKind } from '../fsm/model/types';

interface IconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

function Svg({ size = 18, className, style, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="fsm-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="0.55" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="#252B32" />
      <g stroke="url(#fsm-logo-grad)" strokeWidth="3.5" fill="none" strokeLinecap="round">
        <path d="M18 44 L32 20 L46 44" />
        <path d="M18 44 H46" />
      </g>
      <circle cx="18" cy="44" r="5.5" fill="#2dd4bf" />
      <circle cx="32" cy="20" r="5.5" fill="#38bdf8" />
      <circle cx="46" cy="44" r="5.5" fill="#8b5cf6" />
    </svg>
  );
}

export const IconPlay = (p: IconProps) => (
  <Svg {...p}><path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none" /></Svg>
);
export const IconPause = (p: IconProps) => (
  <Svg {...p}><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" /></Svg>
);
export const IconStepBack = (p: IconProps) => (
  <Svg {...p}><path d="M18 5v14L8 12z" fill="currentColor" stroke="none" /><rect x="5" y="5" width="2.4" height="14" fill="currentColor" stroke="none" /></Svg>
);
export const IconStepFwd = (p: IconProps) => (
  <Svg {...p}><path d="M6 5v14l10-7z" fill="currentColor" stroke="none" /><rect x="16.6" y="5" width="2.4" height="14" fill="currentColor" stroke="none" /></Svg>
);
export const IconRestart = (p: IconProps) => (
  <Svg {...p}><path d="M3 12a9 9 0 1 0 2.6-6.4" /><path d="M3 4v5h5" /></Svg>
);
export const IconUndo = (p: IconProps) => (
  <Svg {...p}><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></Svg>
);
export const IconRedo = (p: IconProps) => (
  <Svg {...p}><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></Svg>
);
export const IconPlus = (p: IconProps) => (
  <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
);
export const IconMinus = (p: IconProps) => (
  <Svg {...p}><path d="M5 12h14" /></Svg>
);
export const IconFit = (p: IconProps) => (
  <Svg {...p}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Svg>
);
export const IconTrash = (p: IconProps) => (
  <Svg {...p}><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7" /></Svg>
);
export const IconCopy = (p: IconProps) => (
  <Svg {...p}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></Svg>
);
export const IconCheck = (p: IconProps) => (
  <Svg {...p}><path d="m4 12.5 5 5L20 6.5" /></Svg>
);
export const IconX = (p: IconProps) => (
  <Svg {...p}><path d="M5 5l14 14M19 5 5 19" /></Svg>
);
export const IconAlert = (p: IconProps) => (
  <Svg {...p}><path d="M12 3 2.5 20h19z" /><path d="M12 10v4M12 17.5v.5" /></Svg>
);
export const IconTrophy = (p: IconProps) => (
  <Svg {...p}><path d="M7 4h10v6a5 5 0 0 1-10 0z" /><path d="M7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5M12 15v3M8 21h8M12 18v3" /></Svg>
);
export const IconLock = (p: IconProps) => (
  <Svg {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Svg>
);
export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}><path d="m9 5 7 7-7 7" /></Svg>
);
export const IconChevronLeft = (p: IconProps) => (
  <Svg {...p}><path d="m15 5-7 7 7 7" /></Svg>
);
export const IconBack = (p: IconProps) => (
  <Svg {...p}><path d="M19 12H5m6-7-7 7 7 7" /></Svg>
);
export const IconBook = (p: IconProps) => (
  <Svg {...p}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></Svg>
);
export const IconFlask = (p: IconProps) => (
  <Svg {...p}><path d="M9 3h6M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3" /><path d="M7.5 14h9" /></Svg>
);
export const IconBulb = (p: IconProps) => (
  <Svg {...p}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1 1.5 1 2.5h6c0-1 .2-1.8 1-2.5A6 6 0 0 0 12 3z" /></Svg>
);
export const IconVolume = (p: IconProps) => (
  <Svg {...p}><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.4 5.6a9 9 0 0 1 0 12.8" /></Svg>
);
export const IconVolumeOff = (p: IconProps) => (
  <Svg {...p}><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" stroke="none" /><path d="m16 9 6 6m0-6-6 6" /></Svg>
);
export const IconGridDots = (p: IconProps) => (
  <Svg {...p}><circle cx="5" cy="5" r="1" fill="currentColor" /><circle cx="12" cy="5" r="1" fill="currentColor" /><circle cx="19" cy="5" r="1" fill="currentColor" /><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /><circle cx="5" cy="19" r="1" fill="currentColor" /><circle cx="12" cy="19" r="1" fill="currentColor" /><circle cx="19" cy="19" r="1" fill="currentColor" /></Svg>
);
export const IconGridLines = (p: IconProps) => (
  <Svg {...p}><path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16" /></Svg>
);
export const IconZap = (p: IconProps) => (
  <Svg {...p}><path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" fill="currentColor" stroke="none" /></Svg>
);
export const IconClock = (p: IconProps) => (
  <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></Svg>
);
export const IconGear = (p: IconProps) => (
  <Svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></Svg>
);
export const IconLayers = (p: IconProps) => (
  <Svg {...p}><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></Svg>
);
export const IconTarget = (p: IconProps) => (
  <Svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /></Svg>
);
export const IconDiamond = (p: IconProps) => (
  <Svg {...p}><path d="M12 3 21 12 12 21 3 12z" /></Svg>
);
export const IconQuestion = (p: IconProps) => (
  <Svg {...p}><path d="M9.2 9a2.9 2.9 0 0 1 5.7.8c0 1.9-2.9 2.2-2.9 3.7" /><path d="M12 17.5v.5" /></Svg>
);
export const IconSend = (p: IconProps) => (
  <Svg {...p}><path d="m21 3-9.5 9.5M21 3l-6.8 18-2.7-8.5L3 9.8z" /></Svg>
);
export const IconPanelLeft = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9.5 4v16" /><rect x="5" y="6.5" width="2.5" height="11" rx="1" fill="currentColor" stroke="none" /></Svg>
);
export const IconPanelRight = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M14.5 4v16" /><rect x="16.5" y="6.5" width="2.5" height="11" rx="1" fill="currentColor" stroke="none" /></Svg>
);
export const IconSliders = (p: IconProps) => (
  <Svg {...p}><path d="M4 7h8M18 7h2M4 17h2M12 17h8" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /></Svg>
);
export const IconGrip = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none" />
  </Svg>
);

/** Node-kind icon + accent color (spec §6.4). */
export const NODE_META: Record<NodeKind, { color: string; colorSoft: string; icon: (p: IconProps) => ReactNode; blurb: string }> = {
  start: { color: '#35d07f', colorSoft: 'rgba(53,208,127,0.16)', icon: IconPlay, blurb: 'Initial entry point of the flow' },
  state: { color: '#2dd4bf', colorSoft: 'rgba(45,212,191,0.16)', icon: IconLayers, blurb: 'Represents a system state' },
  condition: { color: '#f5b544', colorSoft: 'rgba(245,181,68,0.16)', icon: IconDiamond, blurb: 'Branch logic (true / false)' },
  action: { color: '#8b7cf6', colorSoft: 'rgba(139,124,246,0.18)', icon: IconZap, blurb: 'Performs an action (e.g. set output)' },
  end: { color: '#f0564f', colorSoft: 'rgba(240,86,79,0.16)', icon: IconTarget, blurb: 'Terminates the flow' },
};

export function NodeKindIcon({ kind, size = 18, style }: { kind: NodeKind; size?: number; style?: React.CSSProperties }) {
  const Icon = NODE_META[kind].icon;
  return <Icon size={size} style={style} />;
}
