import type { EngineAction, SessionState } from '../types/session';
import { generateId } from './crypto';

export type SyncMessage =
  | { type: 'STATE_UPDATE'; senderId: string; session: SessionState }
  | { type: 'STATE_REQUEST'; senderId: string }
  | { type: 'GM_ACTION'; senderId: string; action: EngineAction };

export interface SessionChannel {
  broadcastState: (session: SessionState) => void;
  requestState: () => void;
  sendGmAction: (action: EngineAction) => void;
  close: () => void;
}

export function createSessionChannel(
  sessionId: string,
  handlers: {
    onStateUpdate?: (session: SessionState) => void;
    onStateRequest?: () => void;
    onGmAction?: (action: EngineAction) => void;
  }
): SessionChannel {
  const senderId = generateId('tab');
  if (typeof BroadcastChannel === 'undefined') {
    return {
      broadcastState: () => {},
      requestState: () => {},
      sendGmAction: () => {},
      close: () => {}
    };
  }

  const channel = new BroadcastChannel(`case_session_${sessionId}`);
  const onMessage = (event: MessageEvent<SyncMessage>) => {
    const msg = event.data;
    if (!msg || msg.senderId === senderId) return;
    if (msg.type === 'STATE_UPDATE') {
      handlers.onStateUpdate?.(msg.session);
    } else if (msg.type === 'STATE_REQUEST') {
      handlers.onStateRequest?.();
    } else if (msg.type === 'GM_ACTION') {
      handlers.onGmAction?.(msg.action);
    }
  };

  channel.addEventListener('message', onMessage);

  return {
    broadcastState: (session) => {
      const payload: SyncMessage = { type: 'STATE_UPDATE', senderId, session };
      channel.postMessage(payload);
    },
    requestState: () => {
      const payload: SyncMessage = { type: 'STATE_REQUEST', senderId };
      channel.postMessage(payload);
    },
    sendGmAction: (action) => {
      const payload: SyncMessage = { type: 'GM_ACTION', senderId, action };
      channel.postMessage(payload);
    },
    close: () => {
      channel.removeEventListener('message', onMessage);
      channel.close();
    }
  };
}
