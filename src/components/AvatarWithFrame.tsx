import { useState } from 'react';

interface AvatarWithFrameProps {
  src?: string;
  name: string;
  frameClass?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: { outer: 'w-8 h-8', text: 'text-[11px]' },
  sm: { outer: 'w-9 h-9', text: 'text-xs' },
  md: { outer: 'w-11 h-11', text: 'text-sm' },
  lg: { outer: 'w-16 h-16', text: 'text-xl' },
};

export function AvatarWithFrame({
  src,
  name,
  frameClass = 'hub-frame-default',
  size = 'sm',
  className = '',
}: AvatarWithFrameProps) {
  const [imgError, setImgError] = useState(false);
  const { outer, text } = SIZE_MAP[size];
  const initial = (name.trim()[0] || 'A').toUpperCase();

  const isGradientWrapper =
    frameClass === 'hub-frame-cobalt' ||
    frameClass === 'hub-frame-gold' ||
    frameClass === 'hub-frame-apex';

  return (
    <div
      className={`relative shrink-0 rounded-full flex items-center justify-center ${outer} ${
        isGradientWrapper ? frameClass : `${frameClass} bg-[#141923]`
      } ${className}`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-[#19202D] flex items-center justify-center">
        {src && !imgError ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className={`font-semibold text-[#F3F6FA] select-none ${text}`}>{initial}</span>
        )}
      </div>
    </div>
  );
}
