import { TelegramUserInfo } from '../types';
import { APP_ASSETS } from '../data/assets';

interface TelegramHapticFeedback {
  impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged?: () => void;
}

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
  };
  ready?: () => void;
  expand?: () => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: TelegramHapticFeedback;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

let hapticsEnabledFlag = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabledFlag = enabled;
}

function getWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function getTelegramInitData(): string {
  const raw = getWebApp()?.initData;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function initTelegramWebApp(): TelegramUserInfo {
  const tg = getWebApp();
  const tgUser = tg?.initDataUnsafe?.user;

  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#0B0E14');
      tg.setBackgroundColor?.('#0B0E14');
    } catch {
      // Safe no-op in older clients or sandboxed browsers
    }
  }

  if (tgUser?.id) {
    return {
      id: tgUser.id,
      first_name: tgUser.first_name || 'Игрок',
      username: tgUser.username || `player_${tgUser.id}`,
      photo_url: tgUser.photo_url || APP_ASSETS.avatarPlayer,
      is_telegram_env: true,
    };
  }

  return {
    id: 10001,
    first_name: 'Alex',
    username: 'alex_nexus',
    photo_url: APP_ASSETS.avatarPlayer,
    is_telegram_env: false,
  };
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  if (!hapticsEnabledFlag) return;
  try {
    getWebApp()?.HapticFeedback?.impactOccurred?.(style);
  } catch {
    // Ignore unsupported platform calls
  }
}

export function hapticNotification(type: 'success' | 'warning' | 'error'): void {
  if (!hapticsEnabledFlag) return;
  try {
    getWebApp()?.HapticFeedback?.notificationOccurred?.(type);
  } catch {
    // Ignore unsupported platform calls
  }
}

export function hapticSelection(): void {
  if (!hapticsEnabledFlag) return;
  try {
    getWebApp()?.HapticFeedback?.selectionChanged?.();
  } catch {
    // Ignore unsupported platform calls
  }
}

export function setVerticalSwipesEnabled(enabled: boolean): void {
  try {
    const tg = getWebApp();
    if (!tg) return;
    if (enabled) {
      tg.enableVerticalSwipes?.();
    } else {
      tg.disableVerticalSwipes?.();
    }
  } catch {
    // Older Telegram clients ignore this call
  }
}

export function setClosingConfirmation(enabled: boolean): void {
  try {
    const tg = getWebApp();
    if (!tg) return;
    if (enabled) {
      tg.enableClosingConfirmation?.();
    } else {
      tg.disableClosingConfirmation?.();
    }
  } catch {
    // Older Telegram clients ignore this call
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
