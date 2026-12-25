import {
  BridgeEventLog,
  BridgeMessage,
  SessionFinishPayload,
} from '../types';
import { HUB_ORIGIN } from '../config/hub';

export const PROTOCOL_VERSION = 'HUB_BRIDGE_V1' as const;

export const BRIDGE_CONFIG = {
  ALLOWED_ORIGINS: [
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000',
    HUB_ORIGIN,
    'https://games.nexusplay.app',
    'https://cdn.nexusplay.app',
  ],
  devMode: true,
};

export interface BridgeHandlers {
  onGameReady: (msg: BridgeMessage) => void;
  onGameHeartbeat: (msg: BridgeMessage) => void;
  onGameFinish: (msg: BridgeMessage<SessionFinishPayload>) => void;
  onRequestPurchase: (msg: BridgeMessage<{ itemId: string; context?: string }>) => void;
  onUnlockAchievement?: (msg: BridgeMessage<{ achievementId: string }>) => void;
  onSaveGameState?: (msg: BridgeMessage<{ state: Record<string, unknown> }>) => void;
  onMatchLockStake?: (
    msg: BridgeMessage<{ stakeCoins: number; mode?: 'bot' | 'pvp'; roomCode?: string }>,
  ) => void;
  onGameError: (msg: BridgeMessage<{ code?: string; message?: string }>) => void;
  onLog?: (entry: BridgeEventLog) => void;
}

export function createBridgeMessage<T extends Record<string, unknown>>(
  type: string,
  payload: T,
  requestId?: string,
): BridgeMessage<T> {
  return {
    protocol: PROTOCOL_VERSION,
    type,
    requestId: requestId || `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    payload,
  };
}

function nowTimeLabel(): string {
  const d = new Date();
  return d.toLocaleTimeString('ru-RU', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function isValidBridgeEnvelope(data: unknown): data is BridgeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Record<string, unknown>;
  return (
    candidate.protocol === PROTOCOL_VERSION &&
    typeof candidate.type === 'string' &&
    typeof candidate.requestId === 'string' &&
    typeof candidate.payload === 'object' &&
    candidate.payload !== null
  );
}

export class GameBridgeController {
  private iframeWindow: Window | null = null;
  private targetOrigin = '*';
  private mountedGameOrigin: string | null = null;
  private handlers: BridgeHandlers;
  private listener: ((event: MessageEvent) => void) | null = null;
  private attached = false;

  constructor(handlers: BridgeHandlers) {
    this.handlers = handlers;
  }

  public updateHandlers(handlers: BridgeHandlers): void {
    this.handlers = handlers;
  }

  public attachIframe(iframe: HTMLIFrameElement | null, entryUrl?: string): void {
    this.iframeWindow = iframe?.contentWindow ?? null;
    if (entryUrl && entryUrl.trim().length > 0) {
      try {
        const parsed = new URL(entryUrl, window.location.origin);
        this.targetOrigin = parsed.origin;
        this.mountedGameOrigin = parsed.origin;
      } catch {
        this.targetOrigin = window.location.origin;
        this.mountedGameOrigin = null;
      }
    } else {
      this.targetOrigin = window.location.origin;
      this.mountedGameOrigin = null;
    }

    if (!this.attached && typeof window !== 'undefined') {
      this.listener = (event: MessageEvent) => this.handleWindowMessage(event);
      window.addEventListener('message', this.listener);
      this.attached = true;
    }
  }

  public detach(): void {
    if (this.listener && typeof window !== 'undefined') {
      window.removeEventListener('message', this.listener);
      this.listener = null;
    }
    this.attached = false;
    this.iframeWindow = null;
  }

  private emitLog(
    direction: BridgeEventLog['direction'],
    type: string,
    message: BridgeMessage | Record<string, unknown>,
    status: BridgeEventLog['status'] = 'ok',
  ): void {
    this.handlers.onLog?.({
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      direction,
      type,
      message,
      timestamp: nowTimeLabel(),
      status,
    });
  }

  private isOriginAllowed(origin: string): boolean {
    if (BRIDGE_CONFIG.ALLOWED_ORIGINS.includes(origin)) return true;
    if (this.mountedGameOrigin && origin === this.mountedGameOrigin) return true;
    if (BRIDGE_CONFIG.devMode && origin === window.location.origin) return true;
    return false;
  }

  private handleWindowMessage(event: MessageEvent): void {
    // Only inspect HUB_BRIDGE_V1 messages
    if (!isValidBridgeEnvelope(event.data)) return;

    // Strict source verification against the mounted game iframe
    if (!this.iframeWindow || event.source !== this.iframeWindow) {
      this.emitLog(
        'SECURITY',
        'SOURCE_REJECTED',
        { reason: 'event.source не совпадает с iframe.contentWindow', origin: event.origin },
        'error',
      );
      return;
    }

    // Strict origin verification
    if (!this.isOriginAllowed(event.origin)) {
      this.emitLog(
        'SECURITY',
        'ORIGIN_REJECTED',
        { reason: `Домен ${event.origin} отсутствует в ALLOWED_ORIGINS` },
        'error',
      );
      return;
    }

    this.routeIncomingMessage(event.data);
  }

  /**
   * Used by the built-in Demo/Test Harness to run the exact same HUB_BRIDGE_V1
   * message routing & validation flow without needing an external hosted game URL.
   */
  public simulateIncomingFromGame<T extends Record<string, unknown>>(
    type: string,
    payload: T,
  ): BridgeMessage<T> {
    const msg = createBridgeMessage(type, payload);
    if (!isValidBridgeEnvelope(msg)) {
      this.emitLog('SECURITY', 'INVALID_ENVELOPE', { msg }, 'error');
      return msg;
    }
    this.routeIncomingMessage(msg);
    return msg;
  }

  private routeIncomingMessage(msg: BridgeMessage): void {
    this.emitLog('GAME→HUB', msg.type, msg, msg.type === 'GAME_ERROR' ? 'error' : 'ok');

    switch (msg.type) {
      case 'GAME_READY':
        this.handlers.onGameReady(msg);
        break;
      case 'GAME_HEARTBEAT':
        this.handlers.onGameHeartbeat(msg);
        break;
      case 'GAME_FINISH':
        this.handlers.onGameFinish(msg as unknown as BridgeMessage<SessionFinishPayload>);
        break;
      case 'REQUEST_PURCHASE':
        this.handlers.onRequestPurchase(msg as BridgeMessage<{ itemId: string; context?: string }>);
        break;
      case 'UNLOCK_ACHIEVEMENT':
        this.handlers.onUnlockAchievement?.(msg as BridgeMessage<{ achievementId: string }>);
        break;
      case 'SAVE_GAME_STATE':
        this.handlers.onSaveGameState?.(msg as BridgeMessage<{ state: Record<string, unknown> }>);
        break;
      case 'MATCH_LOCK_STAKE':
        this.handlers.onMatchLockStake?.(
          msg as BridgeMessage<{ stakeCoins: number; mode?: 'bot' | 'pvp'; roomCode?: string }>,
        );
        break;
      case 'GAME_ERROR':
        this.handlers.onGameError(msg as BridgeMessage<{ code?: string; message?: string }>);
        break;
      default:
        this.emitLog('SECURITY', 'UNKNOWN_EVENT', { type: msg.type }, 'warn');
    }
  }

  public sendToGame<T extends Record<string, unknown>>(
    type: string,
    payload: T,
    requestId?: string,
  ): BridgeMessage<T> {
    const msg = createBridgeMessage(type, payload, requestId);
    if (this.iframeWindow) {
      try {
        this.iframeWindow.postMessage(msg, this.targetOrigin);
      } catch {
        // Fallback when iframe hasn't navigated yet
      }
    }
    this.emitLog('HUB→GAME', type, msg, 'ok');
    return msg;
  }
}
