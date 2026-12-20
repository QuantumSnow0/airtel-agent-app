import { MaterialIcons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { copyTextToClipboard } from "../../lib/clipboard";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { inviteShareMessage } from "../../lib/installer/teamHelpers";
import {
  displayInvitationStatus,
  teamInviteHttpsUrl,
} from "../../lib/installer/teamInviteLinks";
import {
  createOpenTeamInvitation,
  fetchInstallerCreatedInvitations,
  requireInstallerSession,
  revokeTeamInvitation,
} from "../../lib/installer/teamService";
import type {
  InstallerCreatedInvitation,
  TeamPendingInviteRow,
} from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

const RED = "#E11900";

type Props = {
  visible: boolean;
  installerName?: string | null;
  pending: TeamPendingInviteRow[];
  onClose: () => void;
  onChanged: () => void;
};

export function InviteAgentModal({
  visible,
  installerName,
  onClose,
  onChanged,
}: Props) {
  const [creatingLink, setCreatingLink] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [lastShortCode, setLastShortCode] = useState<string | null>(null);
  const [lastExpires, setLastExpires] = useState<string | null>(null);
  const [createdInvites, setCreatedInvites] = useState<
    InstallerCreatedInvitation[]
  >([]);

  const loadCreated = useCallback(async () => {
    const session = await requireInstallerSession();
    if (!session?.userId) return;
    const result = await fetchInstallerCreatedInvitations(session.userId);
    if (!result.error) setCreatedInvites(result.invitations);
  }, []);

  const handleCreateLink = useCallback(async () => {
    setCreatingLink(true);
    try {
      const result = await createOpenTeamInvitation(72);
      if (result.error) {
        Alert.alert("Invite failed", result.error);
        return;
      }
      setLastShortCode(result.shortCode);
      setLastExpires(result.expiresAt);
      onChanged();
      void loadCreated();
      try {
        await Share.share({
          message: inviteShareMessage(result.shortCode, installerName),
        });
      } catch {
        // dismissed
      }
    } finally {
      setCreatingLink(false);
    }
  }, [installerName, loadCreated, onChanged]);

  const handleCopyCode = useCallback(async () => {
    if (!lastShortCode) return;
    const result = await copyTextToClipboard(lastShortCode);
    if (!result.ok) {
      Alert.alert("Copy failed", result.error || "Clipboard is unavailable.");
      return;
    }
    Alert.alert("Copied", "Invitation code copied.");
  }, [lastShortCode]);

  const handleCopyLink = useCallback(async () => {
    if (!lastShortCode) return;
    const result = await copyTextToClipboard(teamInviteHttpsUrl(lastShortCode));
    if (!result.ok) {
      Alert.alert("Copy failed", result.error || "Clipboard is unavailable.");
      return;
    }
    Alert.alert("Copied", "Invitation link copied.");
  }, [lastShortCode]);

  const handleShareAgain = useCallback(async () => {
    if (!lastShortCode) return;
    try {
      await Share.share({
        message: inviteShareMessage(lastShortCode, installerName),
      });
    } catch {
      // dismissed
    }
  }, [installerName, lastShortCode]);

  const handleRevoke = useCallback(
    (invitationId: string) => {
      Alert.alert("Revoke invitation?", "The invite will stop working immediately.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Revoke",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setRevokingId(invitationId);
              try {
                const { error } = await revokeTeamInvitation(invitationId);
                if (error) {
                  Alert.alert("Could not revoke", error);
                  return;
                }
                setLastShortCode(null);
                onChanged();
                void loadCreated();
              } finally {
                setRevokingId(null);
              }
            })();
          },
        },
      ]);
    },
    [loadCreated, onChanged],
  );

  useEffect(() => {
    if (visible) void loadCreated();
  }, [visible, loadCreated]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Invite Your Agent</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
              <MaterialIcons name="close" size={scaleWidth(22)} color="#64748B" />
            </Pressable>
          </View>

          <ScrollView>
            <Text style={styles.sub}>
              Creates a 72-hour invite link and short code for your own recruits.
              Share it privately — don’t post it publicly. WAM platform agents are
              assigned by admins.
            </Text>
            <Pressable
              style={[styles.primaryBtn, creatingLink && styles.btnDisabled]}
              onPress={() => void handleCreateLink()}
              disabled={creatingLink}
            >
              {creatingLink ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <MaterialIcons name="share" size={scaleWidth(18)} color="#FFFFFF" />
                  <Text style={styles.primaryText}>Create & share invite</Text>
                </>
              )}
            </Pressable>

            {lastShortCode ? (
              <View style={styles.tokenCard}>
                <Text style={styles.tokenLabel}>Invitation code</Text>
                <Text style={styles.token} selectable>
                  {lastShortCode}
                </Text>
                <Text style={styles.tokenLabel}>Invitation link</Text>
                <Text style={styles.linkText} selectable>
                  {teamInviteHttpsUrl(lastShortCode)}
                </Text>
                {lastExpires ? (
                  <Text style={styles.tokenMeta}>
                    Expires {new Date(lastExpires).toLocaleString()}
                  </Text>
                ) : null}
                <Pressable style={styles.secondaryBtn} onPress={() => void handleCopyCode()}>
                  <MaterialIcons name="content-copy" size={scaleWidth(16)} color={RED} />
                  <Text style={styles.secondaryText}>Copy code</Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={() => void handleCopyLink()}>
                  <MaterialIcons name="link" size={scaleWidth(16)} color={RED} />
                  <Text style={styles.secondaryText}>Copy link</Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={() => void handleShareAgain()}>
                  <MaterialIcons name="share" size={scaleWidth(16)} color={RED} />
                  <Text style={styles.secondaryText}>Share</Text>
                </Pressable>
              </View>
            ) : null}

            {createdInvites.length > 0 ? (
              <View style={styles.pendingBlock}>
                <Text style={styles.pendingTitle}>Invitations</Text>
                {createdInvites.map((inv) => {
                  const pendingRow = inv.status === "pending";
                  return (
                    <View key={inv.invitationId} style={styles.pendingRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pendingName} numberOfLines={1}>
                          {inv.inviteeName?.trim() ||
                            (inv.inviteeAgentId
                              ? "Targeted invitation"
                              : "Open invitation")}
                        </Text>
                        <Text style={styles.pendingMeta}>
                          {displayInvitationStatus(inv.status, inv.expiresAt)}
                          {inv.shortCode ? ` · ${inv.shortCode}` : ""}
                        </Text>
                      </View>
                      {pendingRow ? (
                        <Pressable
                          onPress={() => handleRevoke(inv.invitationId)}
                          disabled={revokingId === inv.invitationId}
                        >
                          {revokingId === inv.invitationId ? (
                            <ActivityIndicator size="small" color={RED} />
                          ) : (
                            <Text style={styles.revokeText}>Revoke</Text>
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: scaleWidth(20),
    borderTopRightRadius: scaleWidth(20),
    paddingHorizontal: scaleWidth(20),
    paddingBottom: scaleHeight(28),
    paddingTop: scaleHeight(10),
    maxHeight: "90%",
    minHeight: "45%",
  },
  handle: {
    alignSelf: "center",
    width: scaleWidth(40),
    height: scaleHeight(4),
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    marginBottom: scaleHeight(10),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(10),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
  },
  sub: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    lineHeight: scaleFont(19),
    marginBottom: scaleHeight(16),
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(8),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(14),
  },
  btnDisabled: { opacity: 0.7 },
  primaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#FFFFFF",
  },
  tokenCard: {
    marginTop: scaleHeight(14),
    backgroundColor: "#F8FAFC",
    borderRadius: scaleWidth(12),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: scaleWidth(14),
  },
  tokenLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  token: {
    marginTop: scaleHeight(6),
    marginBottom: scaleHeight(10),
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(18),
    letterSpacing: 1,
    color: "#0F172A",
  },
  linkText: {
    marginTop: scaleHeight(4),
    marginBottom: scaleHeight(6),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#0F172A",
  },
  tokenMeta: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  secondaryBtn: {
    marginTop: scaleHeight(10),
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
  },
  secondaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: RED,
  },
  pendingBlock: { marginTop: scaleHeight(18) },
  pendingTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#0F172A",
    marginBottom: scaleHeight(8),
  },
  pendingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: scaleHeight(10),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    gap: scaleWidth(10),
  },
  pendingName: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: "#0F172A",
  },
  pendingMeta: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  revokeText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: RED,
  },
});
