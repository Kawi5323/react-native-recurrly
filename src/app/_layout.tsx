import "@/global.css";
import { ClerkProvider, useAuth, useUser } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useFonts } from "expo-font";
import { SplashScreen, Stack, useGlobalSearchParams, usePathname } from "expo-router";
import { PostHogProvider } from "posthog-react-native";
import { useEffect, useRef } from "react";
import { posthog } from "@/lib/posthog";

SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) throw new Error("Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY");
  const appTree = (
    <ClerkProvider publishableKey={key} tokenCache={tokenCache}>
      <Navigation />
    </ClerkProvider>
  );
  // Skip the provider when PostHog is unconfigured so the app keeps working.
  return posthog ? (
    <PostHogProvider client={posthog}>{appTree}</PostHogProvider>
  ) : (
    appTree
  );
}

function Navigation() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const identifiedUserId = useRef<string | null>(null);
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const [fontsLoaded, fontError] = useFonts({
    "sans-regular": require("../../assets/fonts/PlusJakartaSans-Regular.ttf"),
    "sans-bold": require("../../assets/fonts/PlusJakartaSans-Bold.ttf"),
    "sans-medium": require("../../assets/fonts/PlusJakartaSans-Medium.ttf"),
    "sans-semibold": require("../../assets/fonts/PlusJakartaSans-SemiBold.ttf"),
    "sans-extrabold": require("../../assets/fonts/PlusJakartaSans-ExtraBold.ttf"),
    "sans-light": require("../../assets/fonts/PlusJakartaSans-Light.ttf"),
  });

  useEffect(() => {
    if (fontError) {
      console.error("Font loading error: ", fontError);
    }
    if (isLoaded && (fontsLoaded || fontError)) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, isLoaded]);

  // Identify once when Clerk reports a signed-in user (login, signup or restored
  // session); reset when they sign out so the next user starts clean.
  const userId = user?.id;
  const email = user?.primaryEmailAddress?.emailAddress;
  const name = user?.fullName;
  useEffect(() => {
    if (!isLoaded || !posthog) return;
    if (isSignedIn && userId) {
      if (identifiedUserId.current !== userId) {
        posthog.identify(userId, {
          ...(email ? { email } : {}),
          ...(name ? { name } : {}),
        });
        identifiedUserId.current = userId;
      }
    } else if (!isSignedIn && identifiedUserId.current) {
      posthog.reset();
      identifiedUserId.current = null;
    }
  }, [isLoaded, isSignedIn, userId, email, name]);

  // expo-router does not autocapture navigation, so record each screen view.
  useEffect(() => {
    if (!posthog || !pathname) return;
    posthog.screen(pathname, params as Record<string, string | string[]>);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, JSON.stringify(params)]);

  if (!isLoaded || (!fontsLoaded && !fontError)) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!!isSignedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="subscriptions/[id]" />
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}
