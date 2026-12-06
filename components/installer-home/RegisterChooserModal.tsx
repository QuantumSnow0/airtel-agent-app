import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  airtelRegisterHref,
  safaricomRegisterHref,
} from "../../lib/registrations/airtelRegisterFlow";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type Props = {
  visible: boolean;
  onClose: () => void;
  isInstaller?: boolean;
};

export function RegisterChooserModal({
  visible,
  onClose,
  isInstaller = false,
}: Props) {
  const router = useRouter();

  const go = (path: string) => {
    onClose();
    router.push(path as any);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>Register customer</Text>
          <Text style={styles.sub}>Choose a network to continue</Text>

          <Pressable
            style={styles.row}
            onPress={() => go(airtelRegisterHref(isInstaller))}
            accessibilityRole="button"
            accessibilityLabel="Register Airtel customer"
          >
            <View style={[styles.iconWrap, styles.airtelIcon]}>
              <MaterialIcons name="router" size={scaleWidth(22)} color="#E60012" />
            </View>
            <View style={styles.copy}>
              <Text style={styles.rowTitle}>Airtel 5G</Text>
              <Text style={styles.rowSub}>Home internet registration</Text>
            </View>
            <MaterialIcons name="chevron-right" size={scaleWidth(22)} color="#94A3B8" />
          </Pressable>

          <Pressable
            style={styles.row}
            onPress={() => go(safaricomRegisterHref())}
            accessibilityRole="button"
            accessibilityLabel="Register Safaricom customer"
          >
            <View style={[styles.iconWrap, styles.safIcon]}>
              <MaterialIcons name="router" size={scaleWidth(22)} color="#00A651" />
            </View>
            <View style={styles.copy}>
              <Text style={styles.rowTitle}>Safaricom</Text>
              <Text style={styles.rowSub}>Customer registration</Text>
            </View>
            <MaterialIcons name="chevron-right" size={scaleWidth(22)} color="#94A3B8" />
          </Pressable>

          <Pressable style={styles.cancel} onPress={onClose}>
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
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: scaleWidth(20),
    borderTopRightRadius: scaleWidth(20),
    paddingHorizontal: scaleWidth(20),
    paddingTop: scaleHeight(20),
    paddingBottom: scaleHeight(28),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
  },
  sub: {
    marginTop: scaleHeight(4),
    marginBottom: scaleHeight(16),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: scaleHeight(14),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  iconWrap: {
    width: scaleWidth(42),
    height: scaleWidth(42),
    borderRadius: scaleWidth(12),
    alignItems: "center",
    justifyContent: "center",
    marginRight: scaleWidth(12),
  },
  airtelIcon: {
    backgroundColor: "rgba(230, 0, 18, 0.08)",
  },
  safIcon: {
    backgroundColor: "rgba(0, 166, 81, 0.1)",
  },
  copy: {
    flex: 1,
  },
  rowTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#0F172A",
  },
  rowSub: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  cancel: {
    marginTop: scaleHeight(16),
    alignItems: "center",
    paddingVertical: scaleHeight(12),
  },
  cancelText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(15),
    color: "#64748B",
  },
});
