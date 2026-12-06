import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = { children: ReactNode };
type State = { error: Error | null };

function TeamCrashFallback({
  message,
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Couldn’t open Team</Text>
      <Text style={styles.body}>
        {message?.trim() ||
          "The Team tab hit an unexpected error. You can retry without restarting the app."}
      </Text>
      <Pressable style={styles.btn} onPress={onRetry}>
        <Text style={styles.btnText}>Retry</Text>
      </Pressable>
    </View>
  );
}

/** Expo Router route-level boundary — wraps the screen after the module loads. */
export function ErrorBoundary({
  error,
  retry,
}: {
  error: Error;
  retry: () => Promise<void> | void;
}) {
  return (
    <TeamCrashFallback
      message={error?.message}
      onRetry={() => {
        void retry();
      }}
    />
  );
}

export class TeamTabErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Team tab crashed:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <TeamCrashFallback
        message={this.state.error.message}
        onRetry={() => this.setState({ error: null })}
      />
    );
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    padding: 24,
    justifyContent: "center",
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: 20,
    color: "#0F172A",
    marginBottom: 8,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: "#64748B",
    lineHeight: 20,
    marginBottom: 16,
  },
  btn: {
    alignSelf: "flex-start",
    backgroundColor: "#E11900",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    color: "#FFFFFF",
  },
});
