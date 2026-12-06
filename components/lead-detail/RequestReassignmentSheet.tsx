import { useState } from "react";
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
import {
  REASSIGNMENT_REASONS,
  mapLeadOpsRpcError,
  reassignmentConfirmCopy,
  type ReassignmentReasonId,
} from "../../lib/installer/leadOpsReports";
import { submitLeadReassignmentRequest } from "../../lib/installer/leadOpsReportsService";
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
  leadId: string;
  onClose: () => void;
  onSubmitted: () => void;
};

export function RequestReassignmentSheet({
  visible,
  leadId,
  onClose,
  onSubmitted,
}: Props) {
  const [reason, setReason] = useState<ReassignmentReasonId>("outside_coverage");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const resetAndClose = () => {
    setReason("outside_coverage");
    setNotes("");
    setBusy(false);
    onClose();
  };

  const submit = () => {
    if (reason === "other" && notes.trim().length < 3) {
      Alert.alert("Add a note", "Explain the request when you choose Other.");
      return;
    }
    const copy = reassignmentConfirmCopy();
    Alert.alert(copy.title, copy.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Submit Request",
        onPress: () => {
          void (async () => {
            setBusy(true);
            const result = await submitLeadReassignmentRequest({
              leadId,
              reasonId: reason,
              notes: notes.trim(),
            });
            setBusy(false);
            if (!result.ok) {
              const mapped = mapLeadOpsRpcError(result.error);
              Alert.alert(mapped.title, mapped.body);
              return;
            }
            resetAndClose();
            onSubmitted();
          })();
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={resetAndClose}>
      <Pressable style={styles.backdrop} onPress={resetAndClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <Text style={styles.title}>Request Reassignment</Text>
          <Text style={styles.sub}>
            WAM Admin will review this. The customer stays assigned to you until
            they approve a change.
          </Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {REASSIGNMENT_REASONS.map((row) => (
              <Pressable
                key={row.id}
                style={[styles.choice, reason === row.id && styles.choiceOn]}
                onPress={() => setReason(row.id)}
              >
                <Text style={styles.choiceText}>{row.label}</Text>
              </Pressable>
            ))}
            <TextInput
              style={styles.notes}
              value={notes}
              onChangeText={setNotes}
              placeholder={
                reason === "other" ? "Explain why (required)" : "Notes (optional)"
              }
              placeholderTextColor="#94A3B8"
              multiline
            />
          </ScrollView>
          <Pressable style={styles.primary} onPress={submit} disabled={busy}>
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Submit Request</Text>
            )}
          </Pressable>
          <Pressable onPress={resetAndClose} style={styles.cancel} disabled={busy}>
            <Text style={styles.cancelText}>Cancel</Text>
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
