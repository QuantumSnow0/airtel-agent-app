import { describe, expect, it } from "vitest";
import { eventFromAgentNotification } from "../lib/installer/agentActivity";
import { inboundLeadVerifiedInstalled } from "../lib/installer/installerHomeStats";
import { formatNotificationDisplay } from "../lib/notifications/presentation";
import type { AppNotification } from "../lib/notifications/types";
import {
  applyAuthoritativeWatermarks,
  applyInboxWatermark,
  buildTeamChatThreadRows,
  canSubscribeTeamChatTopic,
  dedupeTeamChatNotifications,
  enrichTeamChatReply,
  formatTeamChatNotificationInApp,
  homeTeamChatPreviews,
  inboxItemForAssignedInstaller,
  inboxLastOutgoingStatus,
  invertedThreadIndex,
  lastDisplayedMessageAt,
  laterWatermark,
  mergeTeamChatDeliveryAcks,
  teamChatDeliveryAckFromIncomingMessage,
  teamChatDeliveryAcksFromInbox,
  teamChatDeliveryAckFromSyncedBacklog,
  teamChatPendingDeliveryConversations,
  teamChatReadAckFromViewableRows,
  canAckTeamChatRead,
  isCompleteIncomingTeamChatPayload,
  mapInboxRow,
  mapRealtimeMessageInsert,
  mergeTeamChatMessages,
  teamChatComposerSafePad,
  teamChatKeyboardLift,
  previewTeamChatBody,
  shouldAutoRetryOutbox,
  teamChatDateLabel,
  teamChatDeliveryStatus,
  teamChatQuoteSenderLabel,
  mergeInstallerTeamChatContacts,
  sortInboxByRecent,
  sortInstallerTeamChatContacts,
  teamChatCopyFromStoredNotification,
  teamChatInAppContextFromInbox,
  teamChatPushCopy,
  TEAM_CHAT_INBOX_LIST_PRIVATE_CHANNELS,
  applyInboxIncomingMessage,
  teamChatShouldDeferReadReveal,
  unreadFromOtherMessages,
  validateTeamChatBody,
  type TeamChatInboxItem,
  type TeamChatMessage,
} from "../lib/team-chat/teamChat";
import {
  clearTeamChatDeliveryAckQueue,
  flushTeamChatDeliveryAcks,
  peekTeamChatDeliveryAckQueue,
  queueTeamChatDeliveryAck,
} from "../lib/team-chat/teamChatDeliveryAck";

const INSTALLER = "installer-1";
const AGENT_A = "agent-a";
const AGENT_B = "agent-b";

function inbox(partial: Partial<TeamChatInboxItem>): TeamChatInboxItem {
  return {
    peerId: AGENT_A,
    peerName: "Martin",
    peerRole: "agent",
    conversationId: "conv-1",
    lastMessagePreview: "Hello",
    lastMessageAt: "2026-11-24T10:00:00.000Z",
    lastSenderId: AGENT_A,
    unreadCount: 1,
    ...partial,
  };
}

function message(partial: Partial<TeamChatMessage>): TeamChatMessage {
  return {
    id: "m1",
    conversationId: "conv-1",
    senderId: AGENT_A,
    body: "Hello",
    createdAt: "2026-11-24T10:00:00.000Z",
    clientIdempotencyKey: "k1",
    ...partial,
  };
}

describe("team chat messaging helpers", () => {
  it("rejects empty and oversize messages", () => {
    expect(validateTeamChatBody("   ").ok).toBe(false);
    expect(validateTeamChatBody("hi").ok).toBe(true);
    expect(validateTeamChatBody("x".repeat(1001)).error).toBe("MESSAGE_TOO_LONG");
  });

  it("keeps chronological order and dedupes optimistic plus realtime rows", () => {
    const local = message({
      id: "local:k1",
      senderId: INSTALLER,
      clientIdempotencyKey: "k1",
      createdAt: "2026-11-24T10:00:01.000Z",
    });
    const live = message({
      id: "server-1",
      senderId: INSTALLER,
      clientIdempotencyKey: "k1",
      createdAt: "2026-11-24T10:00:01.200Z",
    });
    const earlier = message({
      id: "m0",
      body: "Earlier",
      createdAt: "2026-11-24T09:00:00.000Z",
      clientIdempotencyKey: "k0",
    });
    const merged = mergeTeamChatMessages([earlier, local], [live]);
    expect(merged.map((row) => row.id)).toEqual(["m0", "server-1"]);
  });

  it("paginates older pages in front of newer pages", () => {
    const page2 = [
      message({ id: "old", createdAt: "2026-11-24T08:00:00.000Z", clientIdempotencyKey: "old" }),
    ];
    const page1 = [
      message({ id: "new", createdAt: "2026-11-24T12:00:00.000Z", clientIdempotencyKey: "new" }),
    ];
    expect(mergeTeamChatMessages(page2, page1).map((row) => row.id)).toEqual([
      "old",
      "new",
    ]);
  });
});

describe("team chat unread", () => {
  it("counts only the other participant after last-read", () => {
    const count = unreadFromOtherMessages({
      viewerId: INSTALLER,
      lastReadAt: "2026-11-24T10:00:00.000Z",
      messages: [
        { senderId: INSTALLER, createdAt: "2026-11-24T10:01:00.000Z" },
        { senderId: AGENT_A, createdAt: "2026-11-24T09:59:00.000Z" },
        { senderId: AGENT_A, createdAt: "2026-11-24T10:02:00.000Z" },
        { senderId: AGENT_A, createdAt: "2026-11-24T10:03:00.000Z" },
      ],
    });
    expect(count).toBe(2);
  });

  it("uses the latest displayed server timestamp, not optimistic or preview rows", () => {
    expect(
      lastDisplayedMessageAt([
        message({
          id: "local:k",
          createdAt: "2026-11-24T12:00:00.000Z",
          clientIdempotencyKey: "k",
        }),
        message({
          id: "server-1",
          createdAt: "2026-11-24T10:00:00.000Z",
          clientIdempotencyKey: "s1",
        }),
        message({
          id: "server-2",
          createdAt: "2026-11-24T11:00:00.000Z",
          clientIdempotencyKey: "s2",
        }),
      ]),
    ).toBe("2026-11-24T11:00:00.000Z");
    expect(homeTeamChatPreviews([inbox({})], 5)[0]?.lastMessageAt).toBe(
      "2026-11-24T10:00:00.000Z",
    );
  });
});

describe("team chat keyboard lift", () => {
  it("uses the keyboard height and ignores full-window frames that would pin the composer to the top", () => {
    expect(teamChatKeyboardLift({ windowHeight: 800, keyboardHeight: 320 })).toBe(
      320,
    );
    expect(
      teamChatKeyboardLift({
        windowHeight: 800,
        keyboardHeight: 320,
        extra: 32,
      }),
    ).toBe(352);
    expect(teamChatKeyboardLift({ windowHeight: 800, keyboardHeight: 800 })).toBe(
      0,
    );
    expect(teamChatKeyboardLift({ windowHeight: 800, keyboardHeight: 0 })).toBe(0);
    expect(teamChatComposerSafePad({ keyboardLift: 320, safeBottom: 48 })).toBe(
      10,
    );
    expect(teamChatComposerSafePad({ keyboardLift: 0, safeBottom: 24 })).toBe(24);
  });
});

describe("team chat inbox", () => {
  it("sorts by latest message and hides empty threads from Home previews", () => {
    const empty = inbox({
      peerId: AGENT_B,
      conversationId: null,
      lastMessageAt: null,
      lastMessagePreview: null,
      unreadCount: 0,
    });
    const older = inbox({
      conversationId: "conv-old",
      lastMessageAt: "2026-11-24T09:00:00.000Z",
    });
    const newer = inbox({
      conversationId: "conv-new",
      lastMessageAt: "2026-11-24T11:00:00.000Z",
    });
    expect(sortInboxByRecent([empty, older, newer]).map((row) => row.conversationId)).toEqual([
      "conv-new",
      "conv-old",
      null,
    ]);
    expect(homeTeamChatPreviews([empty, older, newer], 5).map((row) => row.conversationId)).toEqual([
      "conv-new",
      "conv-old",
    ]);
  });

  it("keeps an assigned installer discoverable with no history", () => {
    const item = inboxItemForAssignedInstaller({
      installerId: INSTALLER,
      name: "Bonface",
    });
    expect(item.conversationId).toBeNull();
    expect(item.unreadCount).toBe(0);
    expect(item.peerRole).toBe("installer");
  });

  it("lists every active agent, including those with no conversation", () => {
    const memberships = [
      { agentId: AGENT_A, name: "Martin" },
      { agentId: AGENT_B, name: "Alice" },
      { agentId: AGENT_B, name: "Alice" },
    ];
    const ended = inbox({
      peerId: "ended-agent",
      peerName: "Gone",
      conversationId: "conv-ended",
      lastMessageAt: "2026-11-24T12:00:00.000Z",
      unreadCount: 4,
    });
    const unread = inbox({
      peerId: AGENT_A,
      peerName: "Martin",
      conversationId: "conv-1",
      lastMessageAt: "2026-11-24T09:00:00.000Z",
      lastMessagePreview: "Need help",
      unreadCount: 2,
    });
    const contacts = mergeInstallerTeamChatContacts(memberships, [
      ended,
      unread,
    ]);
    expect(contacts.map((row) => row.peerId).sort()).toEqual([AGENT_A, AGENT_B]);
    expect(contacts).toHaveLength(2);
    const alice = contacts.find((row) => row.peerId === AGENT_B);
    expect(alice?.conversationId).toBeNull();
    expect(alice?.lastMessagePreview).toBeNull();
    const martin = contacts.find((row) => row.peerId === AGENT_A);
    expect(martin?.conversationId).toBe("conv-1");
    expect(martin?.lastMessagePreview).toBe("Need help");
    expect(martin?.unreadCount).toBe(2);
  });

  it("sorts unread first, then recent history, then unmessaged agents alphabetically", () => {
    const unreadOlder = inbox({
      peerId: "u1",
      peerName: "Zed",
      conversationId: "c-unread",
      lastMessageAt: "2026-11-24T08:00:00.000Z",
      unreadCount: 1,
    });
    const readNewer = inbox({
      peerId: "r1",
      peerName: "Read",
      conversationId: "c-read",
      lastMessageAt: "2026-11-24T11:00:00.000Z",
      unreadCount: 0,
    });
    const noChatB = inbox({
      peerId: AGENT_B,
      peerName: "Beatrice",
      conversationId: null,
      lastMessageAt: null,
      lastMessagePreview: null,
      unreadCount: 0,
    });
    const noChatA = inbox({
      peerId: "a-new",
      peerName: "Ada",
      conversationId: null,
      lastMessageAt: null,
      lastMessagePreview: null,
      unreadCount: 0,
    });
    expect(
      sortInstallerTeamChatContacts([
        noChatB,
        readNewer,
        noChatA,
        unreadOlder,
      ]).map((row) => row.peerId),
    ).toEqual(["u1", "r1", "a-new", AGENT_B]);
  });
});

describe("team chat notifications", () => {
  it("uses WhatsApp-style sender name and message body for push and in-app", () => {
    const body = "Hello Bonface, the customer is available tomorrow.";
    const push = teamChatPushCopy({
      senderName: "Martin Mwiti",
      body,
    });
    expect(push.title).toBe("Martin Mwiti");
    expect(push.message).toBe(body);
    expect(push.message).not.toMatch(/2547|location|order id/i);

    const stored = teamChatCopyFromStoredNotification({
      title: "Martin Mwiti",
      message: body,
      metadata: {
        conversationId: "conv-1",
        messageId: "m1",
        senderId: AGENT_A,
        senderName: "Martin Mwiti",
        preview: body,
      },
    });
    expect(stored).toEqual(push);

    const notification: AppNotification = {
      id: "n1",
      type: "TEAM_CHAT_MESSAGE",
      title: stored.title,
      message: stored.message,
      isRead: false,
      createdAt: "2026-11-24T10:00:00.000Z",
      relatedId: "conv-1",
      metadata: {
        conversationId: "conv-1",
        messageId: "m1",
        senderId: AGENT_A,
        senderName: "Martin Mwiti",
        preview: body,
      },
    };
    expect(formatNotificationDisplay(notification)).toMatchObject({
      title: "Martin Mwiti",
      message: body,
    });

    const ctx = teamChatInAppContextFromInbox(notification, [
      inbox({
        peerName: "Martin Mwiti",
        lastMessagePreview: "Can you take this install?",
      }),
    ]);
    const inApp = formatTeamChatNotificationInApp({
      senderName: ctx?.teamChatSenderName ?? null,
      preview: ctx?.teamChatPreview ?? null,
      fallbackTitle: notification.title,
      fallbackMessage: notification.message,
    });
    expect(inApp.title).toBe("Martin Mwiti");
    expect(inApp.message).toContain("install");
    expect(previewTeamChatBody("x".repeat(90))?.endsWith("…")).toBe(true);
    expect(
      teamChatPushCopy({ senderName: "Bonface", body: "x".repeat(200) }).message
        .length,
    ).toBeLessThanOrEqual(121);
  });

  it("does not keep generic OS copy once sender name and preview are stored", () => {
    expect(
      teamChatCopyFromStoredNotification({
        title: "New message from your team.",
        message: "Open Team Chat to read it.",
        metadata: {
          senderName: "Martin Mwiti",
          preview: "Hello Bonface",
        },
      }),
    ).toEqual({
      title: "Martin Mwiti",
      message: "Hello Bonface",
    });
  });

  it("dedupes the same message id", () => {
    const a = {
      id: "n1",
      type: "TEAM_CHAT_MESSAGE",
      metadata: { messageId: "m1" },
    };
    const b = {
      id: "n2",
      type: "TEAM_CHAT_MESSAGE",
      metadata: { messageId: "m1" },
    };
    expect(dedupeTeamChatNotifications([a, b])).toHaveLength(1);
  });

  it("does not appear in agent Activity", () => {
    expect(
      eventFromAgentNotification({
        id: "n1",
        type: "TEAM_CHAT_MESSAGE",
        title: "New message from your team.",
        message: "Open Team Chat to read it.",
        isRead: false,
        createdAt: "2026-11-24T10:00:00.000Z",
        relatedId: "conv-1",
      }),
    ).toBeNull();
  });
});

describe("team chat v2 reliability and presentation", () => {
  it("maps own-message status from local state and peer watermarks", () => {
    const base = message({
      senderId: INSTALLER,
      createdAt: "2026-11-24T10:00:00.000Z",
    });
    expect(
      teamChatDeliveryStatus({
        message: { ...base, localStatus: "sending", id: "local:k" },
        viewerId: INSTALLER,
        peerDeliveredAt: null,
        peerReadAt: null,
      }),
    ).toBe("sending");
    expect(
      teamChatDeliveryStatus({
        message: { ...base, localStatus: "sent" },
        viewerId: INSTALLER,
        peerDeliveredAt: null,
        peerReadAt: null,
      }),
    ).toBe("sent");
    expect(
      teamChatDeliveryStatus({
        message: { ...base, localStatus: "sent" },
        viewerId: INSTALLER,
        peerDeliveredAt: "2026-11-24T10:00:01.000Z",
        peerReadAt: null,
      }),
    ).toBe("delivered");
    expect(
      teamChatDeliveryStatus({
        message: { ...base, localStatus: "sent" },
        viewerId: INSTALLER,
        peerDeliveredAt: "2026-11-24T10:00:01.000Z",
        peerReadAt: "2026-11-24T10:00:02.000Z",
      }),
    ).toBe("read");
    expect(
      teamChatDeliveryStatus({
        message: { ...base, localStatus: "failed", id: "local:k" },
        viewerId: INSTALLER,
        peerDeliveredAt: null,
        peerReadAt: null,
      }),
    ).toBe("failed");
    expect(
      teamChatDeliveryStatus({
        message: { ...base, senderId: AGENT_A, localStatus: "sent" },
        viewerId: INSTALLER,
        peerDeliveredAt: "2026-11-24T10:00:01.000Z",
        peerReadAt: "2026-11-24T10:00:02.000Z",
      }),
    ).toBeNull();
  });

  it("does not auto-retry after three attempts", () => {
    expect(
      shouldAutoRetryOutbox({ attempts: 0, lastAttemptAt: null }),
    ).toBe(true);
    expect(
      shouldAutoRetryOutbox({
        attempts: 3,
        lastAttemptAt: "2026-11-24T10:00:00.000Z",
        nowMs: Date.parse("2026-11-24T11:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("keeps one bubble when a timeout later reconciles the persisted row", () => {
    const local = message({
      id: "local:k1",
      senderId: INSTALLER,
      clientIdempotencyKey: "k1",
      localStatus: "failed",
    });
    const live = message({
      id: "server-1",
      senderId: INSTALLER,
      clientIdempotencyKey: "k1",
      localStatus: "sent",
    });
    expect(mergeTeamChatMessages([local], [live]).map((row) => row.id)).toEqual([
      "server-1",
    ]);
  });

  it("keeps reply preview when the server row omits join metadata", () => {
    const optimistic = message({
      id: "local:k1",
      senderId: INSTALLER,
      clientIdempotencyKey: "k1",
      replyToMessageId: "orig-1",
      replyPreview: "Quoted text",
      replySenderId: AGENT_A,
    });
    const live = message({
      id: "server-1",
      senderId: INSTALLER,
      clientIdempotencyKey: "k1",
      replyToMessageId: "orig-1",
    });
    expect(mergeTeamChatMessages([optimistic], [live])[0]).toMatchObject({
      id: "server-1",
      replyPreview: "Quoted text",
      replySenderId: AGENT_A,
    });
  });

  it("enriches a realtime reply from the local catalog", () => {
    const original = message({ id: "orig-1", senderId: AGENT_A, body: "Please call" });
    const reply = message({
      id: "r1",
      senderId: INSTALLER,
      clientIdempotencyKey: "r",
      replyToMessageId: "orig-1",
    });
    expect(enrichTeamChatReply(reply, [original]).replyPreview).toBe("Please call");
  });

  it("never moves watermarks backwards and ignores failed thread fetches", () => {
    expect(
      laterWatermark("2026-11-24T10:00:02.000Z", "2026-11-24T10:00:01.000Z"),
    ).toBe("2026-11-24T10:00:02.000Z");
    const current = {
      peerDeliveredAt: "2026-11-24T10:00:01.000Z",
      peerReadAt: "2026-11-24T10:00:02.000Z",
    };
    expect(
      applyAuthoritativeWatermarks(current, {
        ok: false,
        peerDeliveredAt: null,
        peerReadAt: null,
      }),
    ).toEqual(current);
    expect(
      teamChatDeliveryStatus({
        message: message({
          senderId: INSTALLER,
          createdAt: "2026-11-24T10:00:00.000Z",
          localStatus: "sent",
        }),
        viewerId: INSTALLER,
        peerDeliveredAt: current.peerDeliveredAt,
        peerReadAt: current.peerReadAt,
      }),
    ).toBe("read");
  });

  it("maps inbox ticks for own latest message and omits ticks for peer latest", () => {
    const own = inbox({
      lastSenderId: INSTALLER,
      lastMessageId: "m9",
      lastMessageAt: "2026-11-24T10:00:00.000Z",
      peerDeliveredAt: "2026-11-24T10:00:01.000Z",
      peerReadAt: "2026-11-24T10:00:02.000Z",
    });
    const theirs = inbox({
      lastSenderId: AGENT_A,
      lastMessageAt: "2026-11-24T10:00:00.000Z",
      peerDeliveredAt: "2026-11-24T10:00:01.000Z",
      peerReadAt: "2026-11-24T10:00:02.000Z",
    });
    expect(inboxLastOutgoingStatus({ item: own, viewerId: INSTALLER })).toBe("read");
    expect(inboxLastOutgoingStatus({ item: theirs, viewerId: INSTALLER })).toBeNull();
    const delivered = applyInboxWatermark([own], "conv-1", {
      peerDeliveredAt: "2026-11-24T10:00:01.000Z",
    });
    expect(
      inboxLastOutgoingStatus({ item: delivered[0], viewerId: INSTALLER }),
    ).toBe("read");
    const otherConv = applyInboxWatermark([own], "conv-other", {
      peerReadAt: "2026-11-24T11:00:00.000Z",
    });
    expect(otherConv[0].peerReadAt).toBe("2026-11-24T10:00:02.000Z");
    expect(
      inboxLastOutgoingStatus({
        item: homeTeamChatPreviews([own], 5)[0],
        viewerId: INSTALLER,
      }),
    ).toBe(
      inboxLastOutgoingStatus({ item: own, viewerId: INSTALLER }),
    );
  });

  it("updates list ticks from sent to delivered to read without touching unread order", () => {
    const sent = inbox({
      lastSenderId: INSTALLER,
      lastMessageAt: "2026-11-24T10:00:00.000Z",
      unreadCount: 0,
      peerDeliveredAt: null,
      peerReadAt: null,
    });
    expect(inboxLastOutgoingStatus({ item: sent, viewerId: INSTALLER })).toBe("sent");
    const delivered = applyInboxWatermark([sent], "conv-1", {
      peerDeliveredAt: "2026-11-24T10:00:01.000Z",
    });
    expect(inboxLastOutgoingStatus({ item: delivered[0], viewerId: INSTALLER })).toBe(
      "delivered",
    );
    const read = applyInboxWatermark(delivered, "conv-1", {
      peerReadAt: "2026-11-24T10:00:02.000Z",
    });
    expect(inboxLastOutgoingStatus({ item: read[0], viewerId: INSTALLER })).toBe("read");
    expect(read[0].unreadCount).toBe(0);
    expect(sortInboxByRecent(read)[0].conversationId).toBe("conv-1");
  });

  it("maps extra inbox columns and restricts private topic names", () => {
    const mapped = mapInboxRow({
      peer_id: AGENT_A,
      peer_name: "Martin",
      peer_role: "agent",
      conversation_id: "conv-1",
      last_message_preview: "Hi",
      last_message_at: "2026-11-24T10:00:00.000Z",
      last_sender_id: INSTALLER,
      last_message_id: "m1",
      peer_delivered_at: "2026-11-24T10:00:01.000Z",
      peer_read_at: null,
      unread_count: 0,
    });
    expect(mapped.lastMessageId).toBe("m1");
    expect(mapped.peerDeliveredAt).toBe("2026-11-24T10:00:01.000Z");
    expect(
      canSubscribeTeamChatTopic({
        topic: "team-chat:conv-1",
        conversationId: "conv-1",
      }),
    ).toBe(true);
    expect(
      canSubscribeTeamChatTopic({
        topic: "team-chat-typing-conv-1",
        conversationId: "conv-1",
      }),
    ).toBe(false);
  });

  it("finds inverted list indexes and labels quote senders", () => {
    const rows = [
      ...buildTeamChatThreadRows([
        message({ id: "old", createdAt: "2026-11-24T10:00:00.000Z", clientIdempotencyKey: "a" }),
        message({ id: "hit", createdAt: "2026-11-24T10:01:00.000Z", clientIdempotencyKey: "b" }),
      ]),
    ].reverse();
    expect(invertedThreadIndex(rows, "hit")).toBeGreaterThanOrEqual(0);
    expect(invertedThreadIndex(rows, "missing")).toBe(-1);
    expect(
      teamChatQuoteSenderLabel({
        replySenderId: INSTALLER,
        viewerId: INSTALLER,
        peerName: "Martin",
      }),
    ).toBe("You");
    expect(
      teamChatQuoteSenderLabel({
        replySenderId: AGENT_A,
        viewerId: INSTALLER,
        peerName: "Martin",
      }),
    ).toBe("Martin");
  });

  it("inserts date separators and groups consecutive sender messages", () => {
    expect(teamChatDateLabel("2026-11-24T10:00:00.000Z", new Date("2026-11-24T18:00:00.000Z"))).toBe(
      "Today",
    );
    const rows = buildTeamChatThreadRows(
      [
        message({
          id: "m1",
          createdAt: "2026-11-24T10:00:00.000Z",
          clientIdempotencyKey: "a",
        }),
        message({
          id: "m2",
          createdAt: "2026-11-24T10:01:00.000Z",
          clientIdempotencyKey: "b",
        }),
      ],
      new Date("2026-11-24T18:00:00.000Z"),
    );
    expect(rows[0]).toMatchObject({ kind: "sep", label: "Today" });
    expect(rows[2]).toMatchObject({ kind: "msg", grouped: true, showTime: true });
    expect(rows[1]).toMatchObject({ kind: "msg", grouped: false, showTime: false });
  });
});

describe("team chat delivery vs read acknowledgements", () => {
  const m1 = message({
    id: "m1",
    senderId: INSTALLER,
    createdAt: "2026-11-24T10:00:00.000Z",
  });
  const m2 = message({
    id: "m2",
    senderId: INSTALLER,
    createdAt: "2026-11-24T10:01:00.000Z",
    clientIdempotencyKey: "k2",
  });
  const m3 = message({
    id: "m3",
    senderId: INSTALLER,
    createdAt: "2026-11-24T10:02:00.000Z",
    clientIdempotencyKey: "k3",
  });

  it("1. offline recipient stays sent until rows are synchronized", () => {
    const own = message({ senderId: AGENT_A, localStatus: "sent" });
    expect(
      teamChatDeliveryStatus({
        message: own,
        viewerId: AGENT_A,
        peerDeliveredAt: null,
        peerReadAt: null,
      }),
    ).toBe("sent");
    expect(
      teamChatDeliveryAckFromSyncedBacklog({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        after: null,
        rows: [],
        reachedFloor: false,
      }),
    ).toBeNull();
  });

  it("2. synchronized incoming rows advance delivery", () => {
    expect(
      teamChatDeliveryAckFromSyncedBacklog({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        after: null,
        rows: [m1],
        reachedFloor: true,
      }),
    ).toEqual({ conversationId: "conv-1", seenAt: m1.createdAt });
    expect(
      teamChatDeliveryStatus({
        message: message({ senderId: INSTALLER, createdAt: m1.createdAt }),
        viewerId: INSTALLER,
        peerDeliveredAt: m1.createdAt,
        peerReadAt: null,
      }),
    ).toBe("delivered");
  });

  it("3. failed or incomplete synchronization does not advance delivery", () => {
    expect(
      teamChatDeliveryAckFromSyncedBacklog({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        after: null,
        rows: [m1, m2],
        reachedFloor: false,
      }),
    ).toBeNull();
  });

  it("4. several offline messages are all required before the watermark", () => {
    expect(
      teamChatDeliveryAckFromSyncedBacklog({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        after: null,
        rows: [m1, m2, m3],
        reachedFloor: true,
      }),
    ).toEqual({ conversationId: "conv-1", seenAt: m3.createdAt });
  });

  it("5. latest inbox row from self is never used as a delivery ack", () => {
    expect(
      teamChatDeliveryAcksFromInbox({
        viewerId: AGENT_A,
        items: [
          inbox({
            lastSenderId: AGENT_A,
            lastMessageAt: "2026-11-24T11:00:00.000Z",
          }),
        ],
      }),
    ).toEqual([]);
    const pending = teamChatPendingDeliveryConversations({
      viewerId: AGENT_A,
      items: [
        inbox({
          lastSenderId: AGENT_A,
          lastMessageAt: "2026-11-24T11:00:00.000Z",
          ownDeliveredAt: null,
        }),
      ],
    });
    expect(pending).toEqual([
      { conversationId: "conv-1", after: null },
    ]);
    expect(
      teamChatDeliveryAckFromSyncedBacklog({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        after: null,
        rows: [
          message({
            senderId: AGENT_A,
            createdAt: "2026-11-24T11:00:00.000Z",
          }),
        ],
        reachedFloor: true,
      }),
    ).toBeNull();
  });

  it("6. duplicate and out-of-order events keep the later watermark", () => {
    expect(
      mergeTeamChatDeliveryAcks([
        { conversationId: "conv-1", seenAt: m2.createdAt },
        { conversationId: "conv-1", seenAt: m1.createdAt },
        { conversationId: "conv-1", seenAt: m3.createdAt },
        { conversationId: "conv-1", seenAt: m2.createdAt },
      ]),
    ).toEqual([{ conversationId: "conv-1", seenAt: m3.createdAt }]);
  });

  it("7. failed RPC keeps the acknowledgement for retry", async () => {
    clearTeamChatDeliveryAckQueue();
    queueTeamChatDeliveryAck("conv-1", m1.createdAt);
    await flushTeamChatDeliveryAcks(async () => ({
      ok: false,
      error: "UNAVAILABLE",
    }));
    expect(peekTeamChatDeliveryAckQueue()).toEqual([
      { conversationId: "conv-1", seenAt: m1.createdAt },
    ]);
    clearTeamChatDeliveryAckQueue();
    queueTeamChatDeliveryAck("conv-1", m1.createdAt);
    await flushTeamChatDeliveryAcks(async () => ({ ok: true, error: null }));
    expect(peekTeamChatDeliveryAckQueue()).toEqual([]);
    clearTeamChatDeliveryAckQueue();
  });

  it("8. fetched but off-screen messages are not marked read", () => {
    expect(
      teamChatReadAckFromViewableRows({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        appState: "active",
        focused: true,
        rows: [],
      }),
    ).toBeNull();
  });

  it("9. a visible incoming message is marked read", () => {
    expect(
      teamChatReadAckFromViewableRows({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        appState: "active",
        focused: true,
        rows: [{ kind: "msg", message: m2 }],
      }),
    ).toEqual({ conversationId: "conv-1", seenAt: m2.createdAt });
  });

  it("10. own messages are never acknowledged as read by their sender", () => {
    expect(
      teamChatReadAckFromViewableRows({
        viewerId: INSTALLER,
        conversationId: "conv-1",
        appState: "active",
        focused: true,
        rows: [{ kind: "msg", message: message({ senderId: INSTALLER }) }],
      }),
    ).toBeNull();
    expect(
      isCompleteIncomingTeamChatPayload(
        message({ senderId: INSTALLER }),
        INSTALLER,
      ),
    ).toBe(false);
  });

  it("11. backgrounded or unfocused conversation does not mark read", () => {
    expect(canAckTeamChatRead({ appState: "background", focused: true })).toBe(
      false,
    );
    expect(canAckTeamChatRead({ appState: "active", focused: false })).toBe(
      false,
    );
    expect(
      teamChatReadAckFromViewableRows({
        viewerId: AGENT_A,
        conversationId: "conv-1",
        appState: "active",
        focused: false,
        rows: [{ kind: "msg", message: m1 }],
      }),
    ).toBeNull();
  });

  it("12. Home and Team Chats still avoid per-conversation private channels", () => {
    expect(TEAM_CHAT_INBOX_LIST_PRIVATE_CHANNELS).toBe(false);
  });

  it("acks delivery for complete peer payloads only", () => {
    expect(
      teamChatDeliveryAckFromIncomingMessage({
        viewerId: AGENT_A,
        message: m1,
      }),
    ).toEqual({ conversationId: "conv-1", seenAt: m1.createdAt });
    expect(
      teamChatDeliveryAckFromIncomingMessage({
        viewerId: AGENT_A,
        message: message({ id: "local:k", senderId: INSTALLER }),
      }),
    ).toBeNull();
    expect(
      isCompleteIncomingTeamChatPayload(
        message({ createdAt: "not-a-date", senderId: INSTALLER }),
        AGENT_A,
      ),
    ).toBe(false);
  });

  it("maps camelCase private-channel payloads", () => {
    const mapped = mapRealtimeMessageInsert(
      {
        id: "m9",
        conversationId: "conv-1",
        senderId: INSTALLER,
        body: "Hi",
        createdAt: "2026-12-03T10:00:00.000Z",
        clientIdempotencyKey: "k9",
      },
      "conv-1",
    );
    expect(mapped.body).toBe("Hi");
    expect(mapped.senderId).toBe(INSTALLER);
    expect(mapped.createdAt).toBe("2026-12-03T10:00:00.000Z");
  });

  it("defers read ticks when delivery and read arrive together", () => {
    expect(
      teamChatShouldDeferReadReveal({
        previousDeliveredAt: null,
        previousReadAt: null,
        nextDeliveredAt: "2026-12-03T10:00:01.000Z",
        nextReadAt: "2026-12-03T10:00:02.000Z",
      }),
    ).toBe(true);
    expect(
      teamChatShouldDeferReadReveal({
        previousDeliveredAt: "2026-12-03T10:00:01.000Z",
        previousReadAt: null,
        nextDeliveredAt: "2026-12-03T10:00:01.000Z",
        nextReadAt: "2026-12-03T10:00:02.000Z",
      }),
    ).toBe(false);
  });

  it("patches inbox previews from the app-wide incoming bus", () => {
    const next = applyInboxIncomingMessage(
      [inbox({ unreadCount: 0, lastMessagePreview: "old" })],
      message({ senderId: INSTALLER, body: "Live now" }),
      AGENT_A,
    );
    expect(next[0].lastMessagePreview).toBe("Live now");
    expect(next[0].unreadCount).toBe(1);
  });

  it("keeps sent, delivered and read as distinct tick states", () => {
    const own = message({
      senderId: INSTALLER,
      createdAt: "2026-11-24T10:00:00.000Z",
      localStatus: "sent",
    });
    const args = { message: own, viewerId: INSTALLER };
    expect(
      teamChatDeliveryStatus({ ...args, peerDeliveredAt: null, peerReadAt: null }),
    ).toBe("sent");
    expect(
      teamChatDeliveryStatus({
        ...args,
        peerDeliveredAt: "2026-11-24T10:00:01.000Z",
        peerReadAt: null,
      }),
    ).toBe("delivered");
    expect(
      teamChatDeliveryStatus({
        ...args,
        peerDeliveredAt: "2026-11-24T10:00:01.000Z",
        peerReadAt: "2026-11-24T10:00:02.000Z",
      }),
    ).toBe("read");
  });
});

describe("team chat regressions", () => {
  it("does not change the installer Home Installed definition", () => {
    expect(
      inboundLeadVerifiedInstalled({
        status: "installed",
        installed_at: null,
      }),
    ).toBe(true);
    expect(
      inboundLeadVerifiedInstalled({
        status: "pending_install",
        installed_at: "2026-11-18T11:00:00.000Z",
      }),
    ).toBe(false);
  });
});
