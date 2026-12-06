import type { TeamChatMessage } from "./teamChat";

type IncomingListener = (message: TeamChatMessage) => void;

const incomingListeners = new Set<IncomingListener>();

export function emitTeamChatIncoming(message: TeamChatMessage): void {
  if (!message.id || !message.conversationId) return;
  for (const listener of incomingListeners) {
    listener(message);
  }
}

export function subscribeTeamChatIncoming(
  listener: IncomingListener,
): () => void {
  incomingListeners.add(listener);
  return () => {
    incomingListeners.delete(listener);
  };
}
