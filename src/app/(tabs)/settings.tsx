import { useAuth, useUser } from "@clerk/expo";
import { styled } from "nativewind";
import { usePostHog } from "posthog-react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SafeArea = styled(SafeAreaView);

export default function Settings() {
  const { signOut } = useAuth();
  const { user } = useUser();
  const posthog = usePostHog();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    setBusy(true);
    setError("");
    try {
      // Capture before signOut so the event is still attributed to this user.
      posthog?.capture("user_signed_out");
      posthog?.logger.info("user sign-out requested");
      await signOut();
    } catch (e) {
      posthog?.logger.error("user sign-out failed", { error_name: e instanceof Error ? e.name : "unknown" });
      setError("Could not sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeArea className="auth-safe-area gap-4 p-5">
      <Text className="auth-title">Settings</Text>
      <Text className="auth-label">{user?.primaryEmailAddress?.emailAddress}</Text>
      <Pressable accessibilityRole="button" disabled={busy} className="auth-secondary-button" onPress={logout}>
        <Text className="auth-secondary-button-text">{busy ? "Signing out…" : "Sign out"}</Text>
      </Pressable>
      {!!error && <Text accessibilityRole="alert" className="auth-error">{error}</Text>}
    </SafeArea>
  );
}
