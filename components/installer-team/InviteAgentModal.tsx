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
  TextInput,
  View,
} from "react-native";
import { inviteShareMessage } from "../../lib/installer/teamHelpers";
import {
  displayInvitationStatus,
  teamInviteHttpsUrl,
} from "../../lib/installer/teamInviteLinks";
import {
  formatApproximateDistance,
  formatInviteBusinessName,
  resolveInstallerInviteOrigin,
  type InviteOrigin,
} from "../../lib/installer/inviteAgentLocation";
import {
  createOpenTeamInvitation,
  createTargetedTeamInvitation,
  fetchAvailableAgentsForInstaller,
  fetchInstallerCreatedInvitations,
  requireInstallerSession,
  revokeTeamInvitation,
} from "../../lib/installer/teamService";
import type {
  AvailableAgent,
  InstallerCreatedInvitation,
  TeamPendingInviteRow,
} from "../../lib/installer/teamTypes";
import {
  getAgentAvatarSeed,
  getDiceBearStyleForName,
} from "../../lib/utils/dicebear";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { AgentAvatar } from "../AgentAvatar";

const RED = "#E11900";

type Props = {
  visible: boolean;
  installerName?: string | null;
  pending: TeamPendingInviteRow[];
  onClose: () => void;
  onChanged: () => void;
};

type TabKey = "directory" | "link";

export function InviteAgentModal({
  visible,
  installerName,
  pending,
  onClose,
  onChanged,
}: Props) {
  const [tab, setTab] = useState<TabKey>("directory");
  const [search, setSearch] = useState("");
  const [agents, setAgents] = useState<AvailableAgent[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);
  const [dirError, setDirError] = useState<string | null>(null);
  const [backendMissing, setBackendMissing] = useState(false);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [creatingLink, setCreatingLink] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [lastShortCode, setLastShortCode] = useState<string | null>(null);
  const [lastExpires, setLastExpires] = useState<string | null>(null);
  const [origin, setOrigin] = useState<InviteOrigin | null>(null);
  const [createdInvites, setCreatedInvites] = useState<
    InstallerCreatedInvitation[]
  >([]);

  const loadDirectory = useCallback(async () => {
    setLoadingDir(true);
    setDirError(null);
    try {
      const result = await fetchAvailableAgentsForInstaller(
        search,
        pending,
        origin,
      );
      setAgents(result.agents);
      setBackendMissing(result.backendMissing);
      setDirError(result.error);
    } catch (error) {
      setAgents([]);
      setDirError(
        error instanceof Error ? error.message : "Couldn’t load agents",
      );
    } finally {
      setLoadingDir(false);
    }
  }, [search, pending, origin]);

  useEffect(() => {
    if (!visible) {
      setOrigin(null);
      return;
    }
    let cancelled = false;
    void resolveInstallerInviteOrigin()
      .then((next) => {
        if (!cancelled) setOrigin(next);
      })
      .catch(() => {
        if (!cancelled) setOrigin(null);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || tab !== "directory") return;
    const t = setTimeout(() => {
      void loadDirectory();
    }, 250);
    return () => clearTimeout(t);
  }, [visible, tab, loadDirectory]);

  const loadCreated = useCallback(async () => {
    const session = await requireInstallerSession();
    if (!session?.userId) return;
    const result = await fetchInstallerCreatedInvitations(session.userId);
    if (!result.error) setCreatedInvites(result.invitations);
  }, []);

  const handleTargetedInvite = useCallback(
    (agent: AvailableAgent) => {
      if (agent.invitePending) {
        Alert.alert(
          "Already invited",
          "You already have a pending invite for this agent. Revoke it first to send again.",
        );
        return;
      }
      Alert.alert(
        "Invite agent?",
        `Send a team invitation to ${agent.name?.trim() || "this agent"}? They’ll get an in-app notification when available.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Invite",
            onPress: () => {
              void (async () => {
                setInvitingId(agent.id);
                try {
                  const result = await createTargetedTeamInvitation(agent.id);
                  if (result.error) {
                    Alert.alert("Invite failed", result.error);
                    return;
                  }
                  // Never log result.token
                  onChanged();
                  Alert.alert(
                    "Invitation sent",
                    "The agent will see this in their invitations inbox. Push delivery follows the production notify update.",
                  );
                  void loadDirectory();
                  void loadCreated();
                } finally {
                  setInvitingId(null);
                }
              })();
            },
          },
        ],
      );
    },
    [loadCreated, loadDirectory, onChanged],
  );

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
                void loadDirectory();
                void loadCreated();
              } finally {
                setRevokingId(null);
              }
            })();
          },
        },
      ]);
    },
    [loadCreated, loadDirectory, onChanged],
  );

  useEffect(() => {
    if (visible && tab === "link") void loadCreated();
  }, [visible, tab, loadCreated]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Invite Agent</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
              <MaterialIcons name="close" size={scaleWidth(22)} color="#64748B" />
            </Pressable>
          </View>

          <View style={styles.tabs}>
            <Pressable
              style={[styles.tab, tab === "directory" && styles.tabOn]}
              onPress={() => setTab("directory")}
            >
              <Text style={[styles.tabText, tab === "directory" && styles.tabTextOn]}>
                Available agents
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tab, tab === "link" && styles.tabOn]}
              onPress={() => setTab("link")}
            >
              <Text style={[styles.tabText, tab === "link" && styles.tabTextOn]}>
                Share link
              </Text>
            </Pressable>
          </View>

          {tab === "directory" ? (
            <View style={{ flex: 1 }}>
              <View style={styles.searchBox}>
                <MaterialIcons name="search" size={scaleWidth(18)} color="#94A3B8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search by name or area..."
                  placeholderTextColor="#94A3B8"
                  value={search}
                  onChangeText={setSearch}
                  autoCorrect={false}
                />
              </View>
              <Text style={styles.hint}>
                Approved agents who are not on a team. Distances are approximate
                straight-line, not road travel. Phone numbers are not shown.
              </Text>

              {loadingDir ? (
                <ActivityIndicator color={RED} style={{ marginTop: scaleHeight(20) }} />
              ) : dirError ? (
                <View style={styles.errorCard}>
                  <Text style={styles.errorTitle}>
                    {backendMissing
                      ? "Couldn’t load the agent directory"
                      : "Couldn’t load agents"}
                  </Text>
                  <Text style={styles.errorSub}>{dirError}</Text>
                  <Text style={styles.errorSub}>
                    You can still use Share link as a secondary invite method.
                  </Text>
                </View>
              ) : agents.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>No available agents</Text>
                  <Text style={styles.emptySub}>
                    Try another search, or share an open invite link.
                  </Text>
                </View>
              ) : (
                <ScrollView style={{ flexGrow: 0, maxHeight: scaleHeight(360) }}>
                  {agents.map((agent) => {
                    const name = agent.name?.trim() || "Agent";
                    const business = formatInviteBusinessName({
                      agentName: name,
                      businessName: agent.businessName,
                    });
                    const location = agent.locationLabel || agent.coverageLabel;
                    const showDistance =
                      origin && agent.hasCoordinates && agent.distanceKm != null;
                    return (
                      <View key={agent.id} style={styles.agentRow}>
                        <AgentAvatar
                          seed={getAgentAvatarSeed(name, null, agent.id)}
                          size={scaleWidth(40)}
                          style={getDiceBearStyleForName(name)}
                          fallbackInitial={name.charAt(0).toUpperCase()}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.agentName} numberOfLines={2}>
                            {name}
                          </Text>
                          {business ? (
                            <Text style={styles.agentBusiness} numberOfLines={2}>
                              {business}
                            </Text>
                          ) : null}
                          <View style={styles.locRow}>
                            <MaterialIcons
                              name="location-on"
                              size={scaleWidth(13)}
                              color="#64748B"
                            />
                            <Text style={styles.agentArea} numberOfLines={2}>
                              {location}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.agentDistance,
                              !showDistance && styles.agentDistanceMuted,
                            ]}
                            numberOfLines={1}
                          >
                            {showDistance
                              ? formatApproximateDistance(agent.distanceKm)
                              : "Distance unavailable"}
                          </Text>
                        </View>
                        {agent.invitePending ? (
                          <View style={styles.pendingChip}>
                            <Text style={styles.pendingChipText}>Pending</Text>
                            {agent.pendingInvitationId ? (
                              <Pressable
                                onPress={() =>
                                  handleRevoke(agent.pendingInvitationId!)
                                }
                                hitSlop={6}
                              >
                                {revokingId === agent.pendingInvitationId ? (
                                  <ActivityIndicator size="small" color={RED} />
                                ) : (
                                  <Text style={styles.revokeTiny}>Revoke</Text>
                                )}
                              </Pressable>
                            ) : null}
                          </View>
                        ) : (
                          <Pressable
                            style={styles.inviteChip}
                            onPress={() => handleTargetedInvite(agent)}
                            disabled={invitingId === agent.id}
                          >
                            {invitingId === agent.id ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <Text style={styles.inviteChipText}>Invite</Text>
                            )}
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : (
            <ScrollView>
              <Text style={styles.sub}>
                Creates a 72-hour invitation. Share the HTTPS link or short code
                privately — don’t post it publicly.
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
          )}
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
    minHeight: "55%",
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
  tabs: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
    borderRadius: scaleWidth(12),
    padding: scaleWidth(3),
    marginBottom: scaleHeight(12),
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: scaleHeight(8),
    borderRadius: scaleWidth(10),
  },
  tabOn: { backgroundColor: "#FFFFFF" },
  tabText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  tabTextOn: { color: "#0F172A" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(12),
    minHeight: scaleHeight(42),
  },
  searchInput: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    color: "#0F172A",
    paddingVertical: scaleHeight(8),
  },
  hint: {
    marginTop: scaleHeight(8),
    marginBottom: scaleHeight(8),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#94A3B8",
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(12),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  agentName: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  agentBusiness: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#334155",
  },
  locRow: {
    marginTop: scaleHeight(4),
    flexDirection: "row",
    alignItems: "flex-start",
    gap: scaleWidth(3),
  },
  agentArea: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    lineHeight: scaleFont(16),
    color: "#64748B",
  },
  agentDistance: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#0F172A",
  },
  agentDistanceMuted: {
    fontFamily: "Inter_500Medium",
    color: "#94A3B8",
  },
  inviteChip: {
    alignSelf: "center",
    backgroundColor: RED,
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(8),
    minWidth: scaleWidth(64),
    alignItems: "center",
  },
  inviteChipText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#FFFFFF",
  },
  pendingChip: {
    alignSelf: "center",
    alignItems: "flex-end",
    gap: scaleHeight(2),
  },
  pendingChipText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(11),
    color: "#B45309",
    backgroundColor: "#FEF3C7",
    overflow: "hidden",
    borderRadius: scaleWidth(8),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(4),
  },
  revokeTiny: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: RED,
  },
  errorCard: {
    backgroundColor: "#FFFBEB",
    borderRadius: scaleWidth(12),
    borderWidth: 1,
    borderColor: "#FDE68A",
    padding: scaleWidth(14),
    marginTop: scaleHeight(8),
  },
  errorTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#92400E",
  },
  errorSub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#A16207",
    lineHeight: scaleFont(17),
  },
  emptyCard: {
    paddingVertical: scaleHeight(24),
    alignItems: "center",
  },
  emptyTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#475569",
  },
  emptySub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#94A3B8",
    textAlign: "center",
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
