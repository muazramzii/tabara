import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenHeader } from "../components/ui/controls";
import { ADJUSTMENT_CATEGORY_ID } from "../constants/categories";
import { theme } from "../constants/theme";
import { useAuth } from "../lib/auth-context";
import { addTransaction } from "../lib/db";
import { adjustmentFor } from "../lib/derive";
import { useFinance } from "../lib/finance-context";
import { fmt, monthLabel } from "../lib/format";

/** The largest amount the database accepts for one entry. */
const MAX_BALANCE = 10_000_000;

export default function SetBalance() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { derived, profile, loading, error } = useFinance();

  const [amount, setAmount] = useState("");
  const [salaryIn, setSalaryIn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const salary = profile?.income ?? 0;
  // A correction worked out from a list that didn't load would be wrong.
  const ready = !loading && !error;

  const save = async () => {
    if (!user || !ready || inFlight.current) return;
    const actual = Math.round(Number(amount.trim().replace(",", ".")) * 100) / 100;
    if (!amount.trim() || !Number.isFinite(actual) || actual < 0 || actual > MAX_BALANCE) {
      Alert.alert("Check the amount", "Enter how much money you have, for example 850.50.");
      return;
    }
    if (derived.salaryPending && salaryIn === null) {
      Alert.alert("One more thing", "Say whether this month's salary is already in that amount.");
      return;
    }

    inFlight.current = true;
    setSaving(true);
    try {
      let balance = derived.balance;
      // Record the salary first, so it is not asked for again and counted twice.
      if (derived.salaryPending && salaryIn) {
        await addTransaction(user.id, { amount: salary, type: "income", category: "salary" });
        balance += salary;
      }
      const diff = adjustmentFor(balance, actual);
      if (diff !== 0) {
        await addTransaction(user.id, {
          amount: Math.abs(diff),
          type: diff > 0 ? "income" : "expense",
          category: ADJUSTMENT_CATEGORY_ID,
        });
      }
      router.back();
    } catch (e: any) {
      Alert.alert("Couldn't save", e.message ?? "Try again.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top + theme.space.sm }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScreenHeader title="Current balance" onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>How much money do you have right now? (RM)</Text>
        <TextInput
          style={styles.input}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={theme.muted}
          autoFocus
          accessibilityLabel="Current balance in ringgit"
        />
        <Text style={styles.hint}>
          Add up your bank, e-wallet and cash. Leave out money you have already put into savings.
          {ready ? ` Tabara currently shows ${fmt(derived.balance)}.` : ""}
        </Text>

        {derived.salaryPending && (
          <>
            <Text style={[styles.label, styles.spaced]}>
              Is your {monthLabel()} salary ({fmt(salary)}) already in that amount?
            </Text>
            <View style={styles.choices}>
              {[
                { value: true, label: "Yes, it's in" },
                { value: false, label: "Not yet" },
              ].map((o) => (
                <Pressable
                  key={o.label}
                  style={[styles.choice, salaryIn === o.value && styles.choiceOn]}
                  onPress={() => setSalaryIn(o.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: salaryIn === o.value }}
                >
                  <Text style={[styles.choiceText, salaryIn === o.value && styles.choiceTextOn]}>
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {!!error && <Text style={[styles.hint, styles.spaced]}>{error}</Text>}

        <Pressable
          style={({ pressed }) => [styles.save, (saving || !ready || pressed) && { opacity: 0.6 }]}
          onPress={save}
          disabled={saving || !ready}
        >
          <Text style={styles.saveText}>{saving ? "Saving..." : "Save balance"}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  content: { padding: theme.screenPadding, gap: theme.space.sm },
  label: { fontSize: theme.size.body, fontWeight: "700", color: theme.text },
  spaced: { marginTop: theme.space.lg },
  input: {
    backgroundColor: theme.card,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.border,
    padding: theme.space.base,
    fontSize: theme.size.section,
    fontWeight: "800",
    color: theme.text,
  },
  hint: { fontSize: theme.size.label, color: theme.muted, lineHeight: 19 },
  choices: { flexDirection: "row", gap: theme.space.sm },
  choice: {
    flex: 1,
    alignItems: "center",
    padding: theme.space.base,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.card,
  },
  choiceOn: { backgroundColor: theme.primaryDark, borderColor: theme.primaryDark },
  choiceText: { fontSize: theme.size.label, fontWeight: "700", color: theme.text },
  choiceTextOn: { color: theme.onDark },
  save: {
    backgroundColor: theme.primaryDark,
    borderRadius: theme.radius.md,
    padding: theme.space.base + 2,
    alignItems: "center",
    marginTop: theme.space.xl,
  },
  saveText: { color: theme.onDark, fontSize: theme.size.body, fontWeight: "800" },
});
