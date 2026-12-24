import { useState } from 'react';
import { GameRecord } from '../types';
import { Gamepad2 } from 'lucide-react';

interface GameCoverProps {
  game: GameRecord;
  variant?: 'card' | 'hero';
}

export function GameCover({ game, variant = 'card' }: GameCoverProps) {
  const [failed, setFailed] = useState(false);

  if (variant === 'hero' && game.hero_image && !failed) {
    return (
      <img
        src={game.hero_image}
        alt={game.title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover object-center"
      />
    );
  }

  if (game.cover_image && !failed) {
    // Neighbor square icon artwork has rounded dark corner masking; scale slightly to fill cleanly
    const needsCropScale = game.game_id === 'neighbor';
    return (
      <img
        src={game.cover_image}
        alt={game.title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${needsCropScale ? 'scale-[1.18]' : ''}`}
      />
    );
  }

  // Bespoke inline SVG / CSS visual covers for secondary upcoming slots
  if (game.cover_variant === 'orbit') {
    return (
      <div className="w-full h-full relative overflow-hidden bg-gradient-to-br from-[#0F243B] via-[#0B1220] to-[#080B12] flex items-center justify-center">
        <svg viewBox="0 0 200 200" className="w-full h-full" aria-hidden="true">
          <defs>
            <radialGradient id="orbitGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00D2FF" stopOpacity="0.45" />
              <stop offset="65%" stopColor="#2563EB" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#0B0E14" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="100" cy="100" r="85" fill="url(#orbitGlow)" />
          <ellipse cx="100" cy="100" rx="70" ry="30" fill="none" stroke="#00D2FF" strokeOpacity="0.45" strokeWidth="1.5" transform="rotate(-24 100 100)" />
          <ellipse cx="100" cy="100" rx="52" ry="52" fill="none" stroke="#2563EB" strokeOpacity="0.5" strokeWidth="1.2" strokeDasharray="4 5" />
          <circle cx="100" cy="100" r="18" fill="#141923" stroke="#00D2FF" strokeWidth="2.5" />
          <circle cx="100" cy="100" r="7" fill="#00D2FF" />
          <circle cx="158" cy="74" r="6" fill="#F5B942" />
          <circle cx="54" cy="128" r="4" fill="#60A5FA" />
        </svg>
      </div>
    );
  }

  if (game.cover_variant === 'shadow') {
    return (
      <div className="w-full h-full relative overflow-hidden bg-gradient-to-br from-[#192038] via-[#0F1320] to-[#090B11] flex items-center justify-center">
        <svg viewBox="0 0 200 200" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="cardBlue" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="cardCyan" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#00D2FF" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <rect x="44" y="42" width="70" height="104" rx="10" fill="url(#cardBlue)" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1.5" transform="rotate(-12 79 94)" />
          <rect x="86" y="50" width="70" height="104" rx="10" fill="url(#cardCyan)" stroke="#00D2FF" strokeOpacity="0.7" strokeWidth="1.8" transform="rotate(10 121 102)" />
          <polygon points="121,82 135,102 121,122 107,102" fill="#F5B942" fillOpacity="0.92" transform="rotate(10 121 102)" />
        </svg>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-gradient-to-br from-[#19202D] to-[#0B0E14] flex flex-col items-center justify-center gap-2 p-4 text-center">
      <Gamepad2 className="w-9 h-9 text-[#00D2FF]/75" />
      <span className="text-xs font-medium text-[#8A94A6] line-clamp-1">{game.title}</span>
    </div>
  );
}
