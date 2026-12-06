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
  ISSUE_CATEGORIES,
  issueReportedCopy,
  mapLeadOpsRpcError,
  type IssueCategoryId,
} from "../../lib/installer/leadOpsReports";
import { submitLeadIssueReport } from "../../lib/installer/leadOpsReportsService";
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

export function ReportIssueSheet({
  visible,
  leadId,
  onClose,
  onSubmitted,
}: Props) {
  const [category, setCategory] = useState<IssueCategoryId>("incorrect_info");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const resetAndClose = () => {
    setCategory("incorrect_info");
    setDescription("");
    setBusy(false);
    onClose();
  };

  const submit = () => {
    if (description.trim().length < 8) {
      Alert.alert(
        "Add a description",
        "Describe the problem so WAM Admin can review it.",
      );
      return;
    }
    void (async () => {
      setBusy(true);
      const result = await submitLeadIssueReport({
        leadId,
        categoryId: category,
        description: description.trim(),
      });
      setBusy(false);
      if (!result.ok) {
        const mapped = mapLeadOpsRpcError(result.error);
        Alert.alert(mapped.title, mapped.body);
        return;
      }
      const copy = issueReportedCopy();
      resetAndClose();
      onSubmitted();
      Alert.alert(copy.title, copy.body);
    })();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={resetAndClose}>
      <Pressable style={styles.backdrop} onPress={resetAndClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <Text style={styles.title}>Report Issue</Text>
          <Text style={styles.sub}>
            WAM Admin will review this. The lead status and assignment stay the same.
          </Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {ISSUE_CATEGORIES.map((row) => (
              <Pressable
                key={row.id}
                style={[styles.choice, category === row.id && styles.choiceOn]}
                onPress={() => setCategory(row.id)}
              >
                <Text style={styles.choiceText}>{row.label}</Text>
              </Pressable>
            ))}
            <TextInput
              style={styles.notes}
              value={description}
              onChangeText={setDescription}
              placeholder="Describe the issue"
              placeholderTextColor="#94A3B8"
              multiline
            />
          </ScrollView>
          <Pressable style={styles.primary} onPress={submit} disabled={busy}>
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Submit Report</Text>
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
    minHeight: scaleHeight(88),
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
