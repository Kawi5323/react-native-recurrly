import { useAuth, useUser } from "@clerk/expo";
import { styled } from "nativewind";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SafeArea = styled(SafeAreaView);

export default function Settings() {
  const { signOut } = useAuth();
  const { user } = useUser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await signOut();
    } catch {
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
