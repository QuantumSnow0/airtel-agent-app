import { useEffect, useState } from "react";
import {
  Alert,
  BackHandler,
  Linking,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { Ionicons } from "@expo/vector-icons";
import { SUPPORT_PHONE, SUPPORT_PHONE_TEL } from "../constants/legal";

interface BannedAccountScreenProps {
  onSignOut?: () => Promise<void> | void;
}

/**
 * Full-screen red lockout for banned accounts.
 * Mounted in place of the navigation stack and background managers so the user
 * cannot interact with the app at all.
 */
export function BannedAccountScreen({ onSignOut }: BannedAccountScreenProps) {
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, []);

  const handleCallSupport = async () => {
    try {
      await Linking.openURL(SUPPORT_PHONE_TEL);
    } catch {
      Alert.alert("Call for Assistance", `Please call ${SUPPORT_PHONE}`);
    }
  };

  const handleSignOut = async () => {
    if (!onSignOut || signingOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#991B1B" />

      <View style={styles.iconWrap}>
        <Ionicons name="ban" size={56} color="#FFFFFF" />
      </View>

      <Text style={styles.badge}>ACCOUNT BANNED</Text>
      <Text style={styles.title}>Access Restricted</Text>

      <Text style={styles.detail}>
        Your WAM Apps account has been banned. You can no longer access or use
        any features of this app.
      </Text>

      <Text style={styles.subDetail}>
        If you believe this is a mistake or need assistance regarding your
        account, please call our support team:
      </Text>

      <Pressable
        onPress={handleCallSupport}
        style={({ pressed }) => [
          styles.callButton,
          pressed && styles.callButtonPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Call support at ${SUPPORT_PHONE}`}
      >
        <Ionicons name="call" size={20} color="#991B1B" />
        <Text style={styles.callButtonText}>Call {SUPPORT_PHONE}</Text>
      </Pressable>

      {onSignOut ? (
        <Pressable
          onPress={handleSignOut}
          disabled={signingOut}
          style={({ pressed }) => [
            styles.signOutButton,
            pressed && styles.signOutButtonPressed,
            signingOut && styles.signOutButtonDisabled,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          <Text style={styles.signOutText}>
            {signingOut ? "Signing out..." : "Sign out"}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#991B1B",
    paddingHorizontal: 28,
  },
  iconWrap: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(0, 0, 0, 0.22)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  badge: {
    color: "#FECACA",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.6,
    marginBottom: 8,
    textAlign: "center",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 14,
  },
  detail: {
    color: "#FEE2E2",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 14,
    maxWidth: 340,
  },
  subDetail: {
    color: "#FECACA",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 24,
    maxWidth: 340,
  },
  callButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 12,
    minWidth: 220,
  },
  callButtonPressed: {
    opacity: 0.88,
  },
  callButtonText: {
    color: "#991B1B",
    fontSize: 16,
    fontWeight: "700",
  },
  signOutButton: {
    marginTop: 18,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.45)",
  },
  signOutButtonPressed: {
    opacity: 0.75,
  },
  signOutButtonDisabled: {
    opacity: 0.5,
  },
  signOutText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
