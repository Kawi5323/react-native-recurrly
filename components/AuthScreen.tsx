import { useSignIn, useSignUp } from "@clerk/expo";
import { Link } from "expo-router";
import { styled } from "nativewind";
import { usePostHog } from "posthog-react-native";
import { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const SafeArea = styled(SafeAreaView);
type Step = "credentials" | "signupCode" | "deviceCode" | "totp" | "resetEmail" | "resetCode" | "newPassword";

const titles: Record<Step, string> = {
  credentials: "Welcome back", signupCode: "Check your inbox", deviceCode: "Confirm your sign-in",
  totp: "Verify your sign-in", resetEmail: "Reset your password", resetCode: "Check your inbox",
  newPassword: "Choose a new password",
};

// Matches the minimum configured for this app's email/password strategy.
const minimumPasswordLength = 15;
const passwordHint = `Use at least ${minimumPasswordLength} characters for your password.`;

type AuthIssue = { message?: string; longMessage?: string };

function check(result: { error: (AuthIssue & { errors?: AuthIssue[] }) | null }) {
  if (!result.error) return;
  const issue = result.error.errors?.[0] ?? result.error;
  const message = (issue.longMessage || issue.message || "")
    .replace(/^Clerk:\s*/i, "")
    .split(/\n\s*(?:\(code=|Docs:)/, 1)[0]
    .trim();
  throw new FormError(message || "The request could not be completed. Please try again.");
}
class FormError extends Error {}

export default function AuthScreen({ mode }: { mode: "sign-in" | "sign-up" }) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const posthog = usePostHog();
  const signup = mode === "sign-up";
  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const emailField = step === "credentials" || step === "resetEmail";
  const passwordField = step === "credentials" || step === "newPassword";
  const codeField = !emailField && !passwordField;
  const title = signup && step === "credentials" ? "Create your account" : titles[step];
  const action = step === "credentials" ? (signup ? "Create account" : "Sign in") :
    step === "resetEmail" ? "Send reset code" : step === "newPassword" ? "Save password" : "Verify code";

  function changeStep(next: Step) {
    setStep(next);
    setCode("");
    setPassword("");
    setVisible(false);
    setError("");
    setNotice("");
  }

  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof FormError ? e.message : "Something went wrong. Check your connection and try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function finishSignIn() {
    if (signIn.status === "complete") {
      check(await signIn.finalize());
      posthog?.capture("user_signed_in", { method: "email_password" });
      posthog?.logger.info("user sign-in completed", { method: "email_password" });
    } else if (signIn.status === "needs_second_factor" || signIn.status === "needs_client_trust") {
      if (signIn.supportedSecondFactors.some(f => f.strategy === "totp")) {
        changeStep("totp");
      } else if (signIn.supportedSecondFactors.some(f => f.strategy === "email_code")) {
        changeStep("deviceCode");
        check(await signIn.mfa.sendEmailCode());
      } else {
        throw new FormError("This account requires a verification method not available in the app.");
      }
    } else if (signIn.status === "needs_new_password") {
      changeStep("newPassword");
    } else {
      throw new FormError("Your account needs another verification step before you can sign in.");
    }
  }

  async function sendCode() {
    if (step === "signupCode") check(await signUp.verifications.sendEmailCode());
    else if (step === "deviceCode") check(await signIn.mfa.sendEmailCode());
    else check(await signIn.resetPasswordEmailCode.sendCode());
    setNotice("A fresh code is on its way.");
  }

  async function submit() {
    const identifier = email.trim();
    if (emailField && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier)) throw new FormError("Enter a valid email address.");
    if (passwordField && !password) throw new FormError("Enter your password.");
    if ((signup || step === "newPassword") && passwordField && Array.from(password).length < minimumPasswordLength) throw new FormError(passwordHint);
    if (codeField && !/^\d{6}$/.test(code.trim())) throw new FormError("Enter the six-digit verification code.");
    switch (step) {
      case "credentials":
        if (!signup) {
          check(await signIn.password({ identifier, password }));
          return finishSignIn();
        }
        check(await signUp.password({ emailAddress: identifier, password }));
        if (signUp.status === "complete") {
          check(await signUp.finalize());
          posthog?.capture("user_signed_up", { method: "email_password" });
          return;
        }
        changeStep("signupCode");
        return check(await signUp.verifications.sendEmailCode());
      case "signupCode":
        check(await signUp.verifications.verifyEmailCode({ code }));
        if (signUp.status !== "complete") throw new FormError("Your account needs additional information before sign-up can finish.");
        check(await signUp.finalize());
        posthog?.capture("user_signed_up", { method: "email_password" });
        return;
      case "resetEmail":
        check(await signIn.create({ identifier }));
        check(await signIn.resetPasswordEmailCode.sendCode());
        return changeStep("resetCode");
      case "resetCode":
        check(await signIn.resetPasswordEmailCode.verifyCode({ code }));
        return changeStep("newPassword");
      case "newPassword":
        check(await signIn.resetPasswordEmailCode.submitPassword({ password }));
        posthog?.capture("password_reset_completed");
        break;
      case "totp":
        check(await signIn.mfa.verifyTOTP({ code }));
        break;
      case "deviceCode":
        check(await signIn.mfa.verifyEmailCode({ code }));
        break;
    }
    await finishSignIn();
  }

  const subtitle = step === "credentials" ? (signup ? "Keep your subscriptions and renewal dates in one place." : "Sign in to see your upcoming renewals.") :
    step === "totp" ? "Enter the code from your authenticator app." :
    codeField ? "Enter the six-digit code sent to " + email.trim() + "." :
    step === "resetEmail" ? "Enter your account email to request a reset code." : passwordHint;

  return (
    <SafeArea className="auth-safe-area">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
          <View className="auth-content w-full max-w-[500px] self-center">
            <View className="auth-brand-block">
              <View className="auth-logo-wrap">
                <Image source={require("../assets/icons/logo.png")} resizeMode="contain" className="size-14" />
                <Text className="auth-wordmark">Recurrly</Text>
              </View>
              <Text accessibilityRole="header" className="auth-title">{title}</Text>
              <Text className="auth-subtitle">{subtitle}</Text>
            </View>
            <View className="auth-card"><View className="auth-form">
              {emailField && <View className="auth-field">
                <Text className="auth-label">Email address</Text>
                <TextInput className="auth-input" accessibilityLabel="Email address" editable={!busy} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
              </View>}
              {passwordField && <View className="auth-field">
                <View className="flex-row items-center justify-between">
                  <Text className="auth-label">Password</Text>
                  <Text accessibilityRole="button" className="auth-link" onPress={() => setVisible(!visible)}>{visible ? "Hide password" : "Show password"}</Text>
                </View>
                <TextInput className="auth-input" accessibilityLabel="Password" editable={!busy} value={password} onChangeText={setPassword} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} autoComplete={signup || step === "newPassword" ? "new-password" : "current-password"} onSubmitEditing={() => run(submit)} />
                {signup && <Text className="auth-helper">{passwordHint}</Text>}
              </View>}
              {codeField && <View className="auth-field">
                <Text className="auth-label">Verification code</Text>
                <TextInput className="auth-input" accessibilityLabel="Verification code" editable={!busy} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} onSubmitEditing={() => run(submit)} />
              </View>}
              {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="auth-error">{error}</Text>}
              {!!notice && <Text accessibilityLiveRegion="polite" className="auth-helper">{notice}</Text>}
              <Pressable accessibilityRole="button" disabled={busy} className={busy ? "auth-button auth-button-disabled" : "auth-button"} onPress={() => run(submit)}>
                <Text className="auth-button-text">{busy ? "Please wait…" : action}</Text>
              </Pressable>
              {codeField && step !== "totp" && <Text disabled={busy} accessibilityRole="button" className="auth-link text-center" onPress={() => run(sendCode)}>Resend code</Text>}
              {!signup && step === "credentials" && <Text disabled={busy} accessibilityRole="button" className="auth-link text-center" onPress={() => changeStep("resetEmail")}>Forgot password?</Text>}
            </View></View>
            <View className="auth-link-row">
              {step === "credentials" ? <>
                <Text className="auth-link-copy">{signup ? "Already have an account?" : "New to Recurrly?"}</Text>
                <Link replace disabled={busy} href={signup ? "/sign-in" : "/sign-up"} className="auth-link">{signup ? "Sign in" : "Create account"}</Link>
              </> : <Text disabled={busy} accessibilityRole="button" className="auth-link" onPress={() => run(async () => {
                check(await (signup ? signUp.reset() : signIn.reset()));
                changeStep("credentials");
              })}>{signup ? "Back to sign up" : "Back to sign in"}</Text>}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeArea>
  );
}
