import { Ionicons } from "@expo/vector-icons";
import { Link, router } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { theme } from "../../constants/theme";
import { PasswordRules } from "../../components/ui/password-rules";
import { SocialAuth } from "../../components/ui/social-buttons";
import { isValidPassword, validateUsername } from "../../lib/password";
import { supabase } from "../../lib/supabase";

const capy = require("../../assets/capy-chill.png");

export default function Signup() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // ── unchanged: auth + validation ─────────────────────────
  const handleSignup = async () => {
    const nameError = validateUsername(username);
    if (nameError) {
      Alert.alert("Check your name", nameError);
      return;
    }
    if (!email.trim()) {
      Alert.alert("Hold on", "Enter your email address.");
      return;
    }
    if (!isValidPassword(password)) {
      Alert.alert(
        "Password too weak",
        "Your password needs to meet every requirement listed under the field."
      );
      return;
    }
    if (password !== confirm) {
      Alert.alert("Passwords don't match", "Retype the same password in both fields.");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        // Carried into raw_user_meta_data, which the on_auth_user_created
        // trigger reads to create the profile row. Sending it here rather
        // than writing the row from the app is what makes this work when
        // email confirmation is on and there's no session yet.
        options: { data: { username: username.trim() } },
      });
      // For an email that already has an account Supabase answers one of two
      // ways: with confirmation on, no error and a stand-in user that has no
      // identities (and no email is sent); with it off, an error.
      if (error?.code === "user_already_exists" || data.user?.identities?.length === 0) {
        Alert.alert(
          "Email already registered",
          "There is already an account for this email. Log in instead. If you signed up with Google or Facebook, use that button.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Log in", onPress: () => router.replace("/(auth)/login") },
          ]
        );
        return;
      }
      if (error) throw error;

      // With email confirmation enabled there's no session yet, so we can't
      // write a profile — send them to log in after confirming.
      if (!data.session) {
        Alert.alert(
          "Almost there",
          "Check your email for a confirmation link, then log in."
        );
        router.replace("/(auth)/login");
        return;
      }

      router.replace("/onboarding");
    } catch (e: any) {
      Alert.alert("Sign up failed", e.message ?? "Try again.");
    } finally {
      setLoading(false);
    }
  };

  const mismatch = confirm.length > 0 && password !== confirm;
  const matched = confirm.length > 0 && password === confirm;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Image source={capy} style={styles.capy} resizeMode="contain" />
        <Text style={styles.title}>Create your account</Text>
        <Text style={styles.subtitle}>Your capybara is waiting.</Text>

        <View style={styles.card}>
          <Text style={styles.label}>YOUR NAME</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="person-outline" size={18} color={theme.muted} />
            <TextInput
              style={styles.input}
              placeholder="What should Kapy call you?"
              placeholderTextColor={theme.muted}
              autoCapitalize="words"
              autoComplete="name"
              maxLength={20}
              value={username}
              onChangeText={setUsername}
            />
          </View>

          <Text style={[styles.label, { marginTop: theme.space.base }]}>EMAIL</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="mail-outline" size={18} color={theme.muted} />
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={theme.muted}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          <Text style={[styles.label, { marginTop: theme.space.base }]}>PASSWORD</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="lock-closed-outline" size={18} color={theme.muted} />
            <TextInput
              style={styles.input}
              placeholder="Create a password"
              placeholderTextColor={theme.muted}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
              returnKeyType="next"
            />
            {/* One toggle for both fields — hiding the confirmation while
                showing the original defeats the point of retyping it. */}
            <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={8}>
              <Ionicons
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={18}
                color={theme.muted}
              />
            </Pressable>
          </View>

          {password.length > 0 && <PasswordRules value={password} />}

          <Text style={[styles.label, { marginTop: theme.space.base }]}>
            CONFIRM PASSWORD
          </Text>
          <View
            style={[
              styles.inputWrap,
              mismatch && { borderColor: theme.danger },
              matched && { borderColor: theme.income },
            ]}
          >
            <Ionicons name="lock-closed-outline" size={18} color={theme.muted} />
            <TextInput
              style={styles.input}
              placeholder="Retype your password"
              placeholderTextColor={theme.muted}
              secureTextEntry={!showPassword}
              value={confirm}
              onChangeText={setConfirm}
              onSubmitEditing={handleSignup}
              returnKeyType="go"
            />
            {matched && (
              <Ionicons name="checkmark-circle" size={18} color={theme.income} />
            )}
          </View>

          {mismatch && (
            <Text style={styles.helper}>Passwords don&apos;t match yet</Text>
          )}

          <Pressable
            style={({ pressed }) => [styles.button, (loading || pressed) && { opacity: 0.7 }]}
            onPress={handleSignup}
            disabled={loading}
          >
            <Text style={styles.buttonText}>{loading ? "Creating…" : "Sign up"}</Text>
          </Pressable>

          <SocialAuth />
        </View>

        <Link href="/(auth)/login" style={styles.link}>
          Already have an account? <Text style={styles.linkBold}>Log in</Text>
        </Link>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  content: { flexGrow: 1, justifyContent: "center", padding: theme.space.xl },
  capy: { width: 96, height: 96, alignSelf: "center" },
  title: {
    fontSize: theme.size.display,
    fontWeight: "800",
    color: theme.text,
    textAlign: "center",
    letterSpacing: -0.4,
    marginTop: theme.space.base,
  },
  subtitle: {
    fontSize: theme.size.body,
    color: theme.muted,
    textAlign: "center",
    marginTop: 2,
    marginBottom: theme.space.xl,
  },
  card: {
    backgroundColor: theme.card,
    borderRadius: theme.radius.lg,
    padding: theme.space.lg,
    borderWidth: 1,
    borderColor: theme.border,
    ...theme.shadow,
  },
  label: {
    fontSize: theme.size.caption,
    fontWeight: "800",
    color: theme.muted,
    letterSpacing: 0.6,
    marginBottom: theme.space.sm,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.base,
  },
  input: {
    flex: 1,
    paddingVertical: theme.space.base,
    fontSize: theme.size.body,
    color: theme.text,
  },
  helper: {
    fontSize: theme.size.caption,
    color: theme.danger,
    marginTop: theme.space.sm,
  },
  button: {
    backgroundColor: theme.primaryDark,
    borderRadius: theme.radius.md,
    padding: theme.space.base + 2,
    alignItems: "center",
    marginTop: theme.space.lg,
  },
  buttonText: { color: "#fff", fontSize: theme.size.body, fontWeight: "800" },
  link: {
    color: theme.muted,
    textAlign: "center",
    marginTop: theme.space.xl,
    fontSize: theme.size.body,
  },
  linkBold: { color: theme.accent, fontWeight: "800" },
});
