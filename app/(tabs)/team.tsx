import { ErrorBoundary, TeamTabErrorBoundary } from "../../components/TeamTabErrorBoundary";
import { TeamDirectoryScreen } from "../../components/installer-team/TeamDirectoryScreen";

export { ErrorBoundary };

export default function TeamScreen() {
  return (
    <TeamTabErrorBoundary>
      <TeamDirectoryScreen />
    </TeamTabErrorBoundary>
  );
}
