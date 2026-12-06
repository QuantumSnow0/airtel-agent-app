import { MaterialIcons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Platform } from "react-native";
import type { InboundLead } from "../../lib/dispatch/types";
import {
  defaultFollowUpCallback,
  formatFollowUpCallback,
  applyCallbackPickerChange,
  isCallbackInPast,
  type AndroidCallbackPhase,
} from "../../lib/installer/followUpCallback";
import {
  FOLLOW_UP_REASONS,
  UNSUCCESSFUL_REASONS,
  areOperationalOutcomesEnabled,
  availableInstallerStatusActions,
  followUpReasonLabel,
  installerStatusActionEnabled,
  operationalLeadStatus,
  operationalOutcomeAlert,
  unsuccessfulReasonLabel,
  type FollowUpReasonId,
  type StatusSheetAction,
  type UnsuccessfulReasonId,
} from "../../lib/installer/leadOperationalStatus";
import {
  statusActionLabel,
  statusSheetSubtitle,
  statusSheetTitle,
  unsuccessfulConfirmCopy,
  unsuccessfulSuccessCopy,
} from "../../lib/installer/statusSheetCopy";
import { submitLeadOutcome } from "../../lib/services/leadOutcomeService";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";

const RED = "#E11900";
const INK = "#0F172A";
const MUTED = "#64748B";

type Props = {
  visible: boolean;
  lead: InboundLead;
  isCurrentHandler: boolean;
  hasContacted: boolean;
  orderId: string;
  onOrderIdChange: (value: string) => void;
  imei?: string;
  onImeiChange?: (value: string) => void;
  onClose: () => void;
  onApplied: () => void;
};

const ACTION_ICONS: Record<
  StatusSheetAction,
  keyof typeof MaterialIcons.glyphMap
> = {
  contacted: "phone-in-talk",
  follow_up: "event",
  unsuccessful: "cancel",
  installed: "check-circle",
};

export function UpdateStatusSheet({
  visible,
  lead,
  isCurrentHandler,
  hasContacted,
  orderId,
  onOrderIdChange,
  imei = "",
  onImeiChange,
  onClose,
  onApplied,
}: Props) {
  const operational = operationalLeadStatus(lead);
  const outcomesLive =
    isCurrentHandler &&
    areOperationalOutcomesEnabled(lead.assigned_agent_id);
  const actions = useMemo(
    () =>
      availableInstallerStatusActions({
        operational,
        hasContacted,
        isCurrentHandler,
        product: lead.product,
      }),
    [operational, hasContacted, isCurrentHandler],
  );

  const [step, setStep] = useState<StatusSheetAction | null>(null);
  const [followReason, setFollowReason] = useState<FollowUpReasonId>("no_answer");
  const [failReason, setFailReason] = useState<UnsuccessfulReasonId>("not_interested");
  const [notes, setNotes] = useState("");
  const [callbackDate, setCallbackDate] = useState(defaultFollowUpCallback);
  const [pickerBaseline, setPickerBaseline] = useState(defaultFollowUpCallback);
  const [androidPhase, setAndroidPhase] = useState<AndroidCallbackPhase>("hidden");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep(null);
    setNotes("");
    setBusy(false);
    setAndroidPhase("hidden");
  };

  const close = () => {
    reset();
    onClose();
  };

  const openCallbackPicker = () => {
    setPickerBaseline(new Date(callbackDate));
    setAndroidPhase("date");
  };

  const onCallbackPickerChange = (
    event: { type?: string } | undefined,
    selected?: Date,
  ) => {
    const result = applyCallbackPickerChange({
      platform: Platform.OS,
      phase: androidPhase,
      eventType: event?.type,
      selected,
      current: callbackDate,
      baseline: pickerBaseline,
    });
    setCallbackDate(result.date);
    if (Platform.OS !== "ios") setAndroidPhase(result.phase);
    if (
      Platform.OS !== "ios" &&
      result.phase === "hidden" &&
      event?.type === "set" &&
      isCallbackInPast(result.date)
    ) {
      setCallbackDate(pickerBaseline);
      Alert.alert("Choose a later time", "Pick a date and time in the future.");
    }
  };

  const submitUnsuccessful = async () => {
    const result = await submitLeadOutcome({
      leadId: lead.id,
      action: "unsuccessful",
      unsuccessfulReason: failReason,
      notes: notes.trim() || unsuccessfulReasonLabel(failReason),
    });
    setBusy(false);
    if (!result.success) {
      const alert = operationalOutcomeAlert({
        error: result.error || "Could not update this customer. Try again.",
        statusCode: result.statusCode,
      });
      Alert.alert(alert.title, alert.message);
      return;
    }
    const success = unsuccessfulSuccessCopy();
    Alert.alert(success.title, success.message, [
      {
        text: "OK",
        onPress: () => {
          close();
          onApplied();
        },
      },
    ]);
  };

  const run = async () => {
    if (!step || busy) return;
    setBusy(true);
    if (step === "contacted") {
      const result = await submitLeadOutcome({
        leadId: lead.id,
        action: "kyc_completed",
      });
      setBusy(false);
      if (!result.success) {
        Alert.alert("Could not update", result.error || "Try again.");
        return;
      }
      close();
      onApplied();
      return;
    }
    if (step === "installed") {
      if (lead.product === "airtel" && orderId.trim().length < 3) {
        setBusy(false);
        Alert.alert("Order ID required", "Enter the Airtel Connect Order ID.");
        return;
      }
      if (lead.product !== "airtel") {
        setBusy(false);
        Alert.alert(
          "Not available",
          "This update is only for Airtel installations.",
        );
        return;
      }
      Alert.alert(
        "Confirm installation",
        "This records that you completed the install. Payment is confirmed separately.",
        [
          { text: "Cancel", style: "cancel", onPress: () => setBusy(false) },
          {
            text: "Confirm",
            onPress: () => {
              void (async () => {
                const result = await submitLeadOutcome({
                  leadId: lead.id,
                  action: "installed",
                  airtelSrNumber: orderId.trim(),
                  confirmInstalled: true,
                });
                setBusy(false);
                if (!result.success) {
                  Alert.alert("Could not update", result.error || "Try again.");
                  return;
                }
                close();
                onApplied();
              })();
            },
          },
        ],
      );
      return;
    }
    if (
      (step === "follow_up" || step === "unsuccessful") &&
      !outcomesLive
    ) {
      setBusy(false);
      Alert.alert(
        "Not available",
        "This update is not available for your account yet.",
      );
      return;
    }
    if (step === "follow_up") {
      if (followReason === "other" && notes.trim().length < 3) {
        setBusy(false);
        Alert.alert("Add a note", "Explain the follow-up reason.");
        return;
      }
      if (isCallbackInPast(callbackDate)) {
        setBusy(false);
        Alert.alert("Choose a later time", "Pick a date and time in the future.");
        return;
      }
      const result = await submitLeadOutcome({
        leadId: lead.id,
        action: "follow_up",
        followUpReason: followReason,
        notes: notes.trim() || followUpReasonLabel(followReason),
        callbackAt: callbackDate.toISOString(),
      });
      setBusy(false);
      if (!result.success) {
        const alert = operationalOutcomeAlert({
          error: result.error || "Could not schedule this follow-up. Try again.",
          statusCode: result.statusCode,
        });
        Alert.alert(alert.title, alert.message);
        return;
      }
      close();
      onApplied();
      return;
    }
    if (failReason === "other" && notes.trim().length < 3) {
      setBusy(false);
      Alert.alert("Add a note", "Explain why the lead was unsuccessful.");
      return;
    }
    const confirm = unsuccessfulConfirmCopy(unsuccessfulReasonLabel(failReason));
    Alert.alert(confirm.title, confirm.message, [
      {
        text: confirm.cancel,
        style: "cancel",
        onPress: () => setBusy(false),
      },
      {
        text: confirm.confirm,
        style: "destructive",
        onPress: () => {
          void submitUnsuccessful();
        },
      },
    ]);
  };

  const showIosPicker = Platform.OS === "ios" && step === "follow_up";
  const showAndroidPicker =
    Platform.OS !== "ios" &&
    step === "follow_up" &&
    (androidPhase === "date" || androidPhase === "time");

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable
          style={styles.sheet}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.handle} />
          <Text style={styles.title}>{statusSheetTitle(step)}</Text>
          <Text style={styles.sub}>{statusSheetSubtitle(step)}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {!step
              ? actions.map((action) => {
                  const state = installerStatusActionEnabled({
                    action,
                    hasContacted,
                    operational,
                    installerId: lead.assigned_agent_id,
                  });
                  return (
                    <Pressable
                      key={action}
                      style={[styles.row, !state.enabled && styles.rowDisabled]}
                      onPress={() => {
                        if (!state.enabled) {
                          Alert.alert(
                            statusActionLabel(action),
                            state.hint || "This update is not available yet.",
                          );
                          return;
                        }
                        setStep(action);
                      }}
                    >
                      <MaterialIcons
                        name={ACTION_ICONS[action]}
                        size={scaleWidth(18)}
                        color={state.enabled ? RED : "#94A3B8"}
                      />
                      <Text
                        style={[
                          styles.rowText,
                          !state.enabled && styles.rowTextDisabled,
                        ]}
                      >
                        {statusActionLabel(action)}
                      </Text>
                      {state.hint ? (
                        <Text style={styles.pendingTag}>{state.hint}</Text>
                      ) : null}
                    </Pressable>
                  );
                })
              : null}

            {step === "follow_up" ? (
              <>
                {FOLLOW_UP_REASONS.map((reason) => (
                  <Pressable
                    key={reason.id}
                    style={[
                      styles.choice,
                      followReason === reason.id && styles.choiceOn,
                    ]}
                    onPress={() => setFollowReason(reason.id)}
                  >
                    <Text style={styles.choiceText}>{reason.label}</Text>
                  </Pressable>
                ))}
                <Text style={styles.label}>Callback</Text>
                {Platform.OS !== "ios" ? (
                  <Pressable style={styles.dateBtn} onPress={openCallbackPicker}>
                    <Text style={styles.dateBtnText}>
                      {formatFollowUpCallback(callbackDate)}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.dateBtnText}>
                    {formatFollowUpCallback(callbackDate)}
                  </Text>
                )}
                {showIosPicker ? (
                  <DateTimePicker
                    value={callbackDate}
                    mode="datetime"
                    display="spinner"
                    minimumDate={new Date()}
                    onChange={onCallbackPickerChange}
                  />
                ) : null}
                {showAndroidPicker ? (
                  <DateTimePicker
                    value={callbackDate}
                    mode={androidPhase === "time" ? "time" : "date"}
                    display="default"
                    minimumDate={androidPhase === "date" ? new Date() : undefined}
                    onChange={onCallbackPickerChange}
                  />
                ) : null}
                <TextInput
                  style={styles.notes}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Notes (required for Other)"
                  placeholderTextColor="#94A3B8"
                  multiline
                />
              </>
            ) : null}

            {step === "unsuccessful" ? (
              <>
                {UNSUCCESSFUL_REASONS.map((reason) => (
                  <Pressable
                    key={reason.id}
                    style={[
                      styles.choice,
                      failReason === reason.id && styles.choiceOn,
                    ]}
                    onPress={() => setFailReason(reason.id)}
                  >
                    <Text style={styles.choiceText}>{reason.label}</Text>
                  </Pressable>
                ))}
                <TextInput
                  style={styles.notes}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Notes (required for Other)"
                  placeholderTextColor="#94A3B8"
                  multiline
                />
              </>
            ) : null}

            {step === "installed" && lead.product === "airtel" ? (
              <TextInput
                style={styles.order}
                value={orderId}
                onChangeText={onOrderIdChange}
                placeholder="Airtel Connect Order ID"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
              />
            ) : null}
          </ScrollView>

          {step ? (
            <Pressable style={styles.primary} onPress={() => void run()} disabled={busy}>
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryText}>
                  {step === "installed" ? "Confirm installed" : "Save status"}
                </Text>
              )}
            </Pressable>
          ) : null}
          <Pressable onPress={step ? reset : close} style={styles.cancel} disabled={busy}>
            <Text style={styles.cancelText}>{step ? "Back" : "Cancel"}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: scaleWidth(18),
    borderTopRightRadius: scaleWidth(18),
    paddingHorizontal: scaleWidth(18),
    paddingTop: scaleHeight(8),
    paddingBottom: scaleHeight(24),
    maxHeight: "88%",
  },
  handle: {
    alignSelf: "center",
    width: scaleWidth(40),
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    marginBottom: scaleHeight(10),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: INK,
  },
  sub: {
    marginTop: scaleHeight(4),
    marginBottom: scaleHeight(10),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(12),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  rowText: {
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(15),
    color: INK,
  },
  rowDisabled: {
    opacity: 0.7,
  },
  rowTextDisabled: {
    color: MUTED,
  },
  pendingTag: {
    maxWidth: scaleWidth(140),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
    color: "#7C3AED",
    textAlign: "right",
  },
  choice: {
    paddingVertical: scaleHeight(10),
    paddingHorizontal: scaleWidth(10),
    borderRadius: scaleWidth(10),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: scaleHeight(6),
  },
  choiceOn: {
    borderColor: RED,
    backgroundColor: "#FFF5F5",
  },
  choiceText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(14),
    color: INK,
  },
  label: {
    marginTop: scaleHeight(8),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: MUTED,
  },
  dateBtn: {
    marginTop: scaleHeight(6),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(10),
    padding: scaleWidth(10),
  },
  dateBtnText: {
    marginTop: scaleHeight(6),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: INK,
  },
  notes: {
    marginTop: scaleHeight(10),
    minHeight: scaleHeight(72),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(10),
    padding: scaleWidth(10),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    color: INK,
    textAlignVertical: "top",
  },
  order: {
    marginTop: scaleHeight(8),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(10),
    padding: scaleWidth(12),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(15),
    color: INK,
  },
  primary: {
    marginTop: scaleHeight(12),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    minHeight: scaleHeight(46),
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#FFFFFF",
  },
  cancel: {
    marginTop: scaleHeight(8),
    alignItems: "center",
    paddingVertical: scaleHeight(8),
  },
  cancelText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: MUTED,
  },
});
