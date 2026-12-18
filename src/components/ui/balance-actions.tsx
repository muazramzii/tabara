import { router } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../../constants/theme";
import { useAuth } from "../../lib/auth-context";
import { addTransaction } from "../../lib/db";
import { isAdjustment } from "../../lib/derive";
import { useFinance } from "../../lib/finance-context";
import { fmt, monthLabel } from "../../lib/format";

/**
 * What sits under the balance on Home: asking for the real balance the first
 * time, and asking whether this month's salary has arrived. The salary is only
 * added when the person says so — the profile figure alone is just a plan.
 */
export function BalanceActions() {
  const { user } = useAuth();
  const { derived, transactions, profile, loading, error } = useFinance();
  const [dismissed, setDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  if (loading || error) return null;

  const salary = profile?.income ?? 0;
  const balanceWasSet = transactions.some(isAdjustment);
  const openSetBalance = () => router.push("/set-balance");

  const addSalary = async () => {
    if (!user || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await addTransaction(user.id, { amount: salary, type: "income", category: "salary" });
    } catch (e: any) {
      Alert.alert("Couldn't save", e.message ?? "Try again.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {!balanceWasSet ? (
        <View style={styles.card}>
          <Text style={styles.title}>Is this your real balance?</Text>
          <Text style={styles.body}>
            Tell Tabara how much you actually have, and it will carry on from there.
          </Text>
          <Pressable style={styles.primary} onPress={openSetBalance} accessibilityRole="button">
            <Text style={styles.primaryText}>Set current balance</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={openSetBalance} hitSlop={8} accessibilityRole="button">
          <Text style={styles.link}>Adjust balance</Text>
        </Pressable>
      )}

      {/* One question at a time: with history but no balance yet, the balance
          form asks about the salary itself. */}
      {(balanceWasSet || transactions.length === 0) && derived.salaryPending && !dismissed && (
        <View style={styles.card}>
          <Text style={styles.title}>Has your {monthLabel()} salary come in?</Text>
          <Text style={styles.body}>{fmt(salary)} will be added to your balance.</Text>
          <View style={styles.row}>
            <Pressable
              style={[styles.primary, styles.grow, saving && { opacity: 0.6 }]}
              onPress={addSalary}
              disabled={saving}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>{saving ? "Saving..." : "Yes, add it"}</Text>
            </Pressable>
            <Pressable
              style={[styles.secondary, styles.grow]}
              onPress={() => setDismissed(true)}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryText}>Not yet</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: theme.space.sm },
  card: {
    backgroundColor: theme.card,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.border,
    padding: theme.space.base,
    gap: theme.space.sm,
  },
  title: { fontSize: theme.size.body, fontWeight: "800", color: theme.text },
  body: { fontSize: theme.size.label, color: theme.muted, lineHeight: 19 },
  row: { flexDirection: "row", gap: theme.space.sm },
  grow: { flex: 1 },
  primary: {
    backgroundColor: theme.primaryDark,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    alignItems: "center",
  },
  primaryText: { color: theme.onDark, fontSize: theme.size.label, fontWeight: "800" },
  secondary: {
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.border,
    padding: theme.space.md,
    alignItems: "center",
  },
  secondaryText: { color: theme.text, fontSize: theme.size.label, fontWeight: "700" },
  link: {
    alignSelf: "flex-end",
    fontSize: theme.size.label,
    fontWeight: "700",
    color: theme.primary,
  },
});
