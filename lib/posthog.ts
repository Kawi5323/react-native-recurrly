import Constants from "expo-constants";
import PostHog from "posthog-react-native";

// Read the project token optionally from app.config.js extras and never construct PostHog
// with a placeholder token when POSTHOG_PROJECT_TOKEN is unset.
const rawProjectToken = Constants.expoConfig?.extra?.posthogProjectToken as
  | string
  | undefined;
const token = rawProjectToken?.trim() || undefined;
const rawHost = Constants.expoConfig?.extra?.posthogHost as string | undefined;
const host = rawHost?.trim() || "https://us.i.posthog.com";

if (!token && __DEV__) {
  console.error(
    "POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once POSTHOG_PROJECT_TOKEN is configured",
  );
}

/**
 * PostHog client instance. Null when POSTHOG_PROJECT_TOKEN is unset, so call sites use `posthog?.`.
 *
 * @see https://posthog.com/docs/libraries/react-native
 */
export const posthog: PostHog | null = token
  ? new PostHog(token, {
      host,
      captureAppLifecycleEvents: true,
      // SDK-native log capture: only lines emitted via posthog.logger / posthog.captureLog are exported.
      logs: {
        serviceName: "subscription-tracker",
        serviceVersion: Constants.expoConfig?.version,
        environment: __DEV__ ? "development" : "production",
      },
      // Global exception autocapture: uncaught JS errors, unhandled promise rejections and console.error.
      errorTracking: {
        autocapture: {
          uncaughtExceptions: true,
          unhandledRejections: true,
          console: ["error"],
        },
      },
    })
  : null;

if (posthog && __DEV__) {
  posthog.debug(true);
}
