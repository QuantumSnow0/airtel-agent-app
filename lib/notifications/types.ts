export type NotificationType =
  | "REGISTRATION_STATUS_CHANGE"
  | "EARNINGS_UPDATE"
  | "ACCOUNT_STATUS_CHANGE"
  | "SYNC_FAILURE"
  | "SYSTEM_ANNOUNCEMENT"
  | "PAYOUT_RECEIVED"
  | "LEAD_OFFER"
  | "LEAD_OVERDUE"
  | "LEAD_INSTALLED"
  | "LEAD_SUBMITTED_STATUS"
  | "LEAD_TEAM_ASSIGNED"
  | "TEAM_INVITATION"
  | "TEAM_LEAD_HANDOVER_REQUESTED"
  | "TEAM_LEAD_HANDOVER_ACCEPTED"
  | "TEAM_LEAD_HANDOVER_DECLINED"
  | "LEAD_OPS_REASSIGNMENT"
  | "LEAD_OPS_ISSUE"
  | "TEAM_CHAT_MESSAGE";

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  relatedId?: string;
  metadata?: Record<string, unknown>;
};
