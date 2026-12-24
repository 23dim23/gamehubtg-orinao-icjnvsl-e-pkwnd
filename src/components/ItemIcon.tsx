import {
  Aperture,
  Award,
  Circle,
  Coins,
  Crown,
  Gem,
  Gift,
  Orbit,
  Package,
  Shield,
  Star,
  TrendingUp,
  User,
  Wallet,
  Zap,
} from 'lucide-react';

interface ItemIconProps {
  name: string;
  color: string;
  className?: string;
}

export function ItemIcon({ name, color, className = 'w-7 h-7' }: ItemIconProps) {
  const style = { color };
  switch (name) {
    case 'zap':
      return <Zap className={className} style={style} />;
    case 'shield':
      return <Shield className={className} style={style} />;
    case 'crown':
      return <Crown className={className} style={style} />;
    case 'aperture':
      return <Aperture className={className} style={style} />;
    case 'orbit':
      return <Orbit className={className} style={style} />;
    case 'award':
      return <Award className={className} style={style} />;
    case 'gem':
      return <Gem className={className} style={style} />;
    case 'coins':
      return <Coins className={className} style={style} />;
    case 'trending':
      return <TrendingUp className={className} style={style} />;
    case 'package':
      return <Package className={className} style={style} />;
    case 'wallet':
      return <Wallet className={className} style={style} />;
    case 'gift':
      return <Gift className={className} style={style} />;
    case 'star':
      return <Star className={className} style={style} />;
    case 'circle':
      return <Circle className={className} style={style} />;
    default:
      return <User className={className} style={style} />;
  }
}
