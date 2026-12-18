import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDialog } from "../../components/ui/app-dialog";
import { CategoryField } from "../../components/ui/category-field";
import { Segmented } from "../../components/ui/controls";
import { DateField } from "../../components/ui/date-field";
import { categoriesFor } from "../../constants/categories";
import { theme } from "../../constants/theme";
import { scanReceipt } from "../../lib/ai";
import { useAuth } from "../../lib/auth-context";
import { addTransaction, deleteTransaction, type TxnType } from "../../lib/db";
import { cat, fmt, fmtDate, isThisMonth, monthLabel } from "../../lib/format";
import { uploadReceipt } from "../../lib/receipts";

// A photo chosen in this screen, kept in memory until the transaction is saved.
type Photo = { base64: string; mime?: string; uri: string };

export default function Add() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const dialog = useDialog();
  const [type, setType] = useState<TxnType>("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string>("food");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(new Date());
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  // Optional proof of purchase. Expenses only: income has no receipt.
  const [receipt, setReceipt] = useState<Photo | null>(null);

  // Expenses and income need different category lists — filing a salary under
  // "Food & Drink" skewed the donut and the needs/wants split.
  const categories = categoriesFor(type);

  const changeType = (next: TxnType) => {
    setType(next);
    if (next === "income") setReceipt(null);
    // The current pick won't exist in the other list, so land on its first entry.
    const list = categoriesFor(next);
    if (!list.some((c) => c.id === category)) setCategory(list[0].id);
  };

  // ── unchanged: save ──────────────────────────────────────
  const save = async () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) {
      Alert.alert("Hold on", "Enter a valid amount.");
      return;
    }
    if (!user) {
      Alert.alert("Not signed in", "Log in again to save transactions.");
      return;
    }
    setSaving(true);
    try {
      // Upload first so the row can point at the file. A failed upload must
      // not silently drop the photo, so ask before saving without it.
      let receiptPath: string | undefined;
      if (receipt && type === "expense") {
        try {
          receiptPath = await uploadReceipt(user.id, receipt.base64, receipt.mime);
        } catch {
          const choice = await dialog.show({
            title: "Photo could not be attached",
            message:
              "The receipt photo could not be uploaded. Would you like to save the transaction without it?",
            mood: "careful",
            buttons: [
              { key: "save", label: "Save without photo", tone: "primary" },
              { key: "cancel", label: "Cancel", tone: "secondary" },
            ],
          });
          if (choice !== "save") return;
        }
      }
      await addTransaction(user.id, {
        amount: amt,
        type,
        category,
        note: note.trim(),
        date,
        receiptPath,
      });
      setAmount("");
      setNote("");
      setReceipt(null);

      // Saving used to navigate away in silence. That is fine when the entry
      // lands in the current month — you see the month's figures move. When it
      // does not, only the balance changes, so say where the entry went.
      if (!isThisMonth(date)) {
        Alert.alert(
          "Saved to " + monthLabel(date),
          `RM ${amt.toFixed(2)} was recorded on ${fmtDate(date)}. It counts toward ` +
            `your balance, but not toward your ${monthLabel(new Date())} totals. ` +
            `You can see it in History.`,
          [{ text: "OK", onPress: () => router.navigate("/(tabs)") }]
        );
        return;
      }

      router.navigate("/(tabs)");
    } catch (e: any) {
      Alert.alert("Couldn't save", e.message ?? "Try again.");
    } finally {
      setSaving(false);
    }
  };

  // ── photos ───────────────────────────────────────────────
  // Shared by "Scan a receipt" and "Attach a photo". Returns null when the
  // person backs out or access is refused.
  const pickPhoto = async (source: "camera" | "library"): Promise<Photo | null> => {
    const perm =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      // iOS asks only once; after a refusal the only way back is Settings, so
      // say so and offer to open it.
      const choice = await dialog.show({
        title: "Permission required",
        message:
          source === "camera"
            ? "Camera access is turned off. Please allow it in Settings to photograph a receipt."
            : "Photo access is turned off. Please allow it in Settings to choose a receipt.",
        mood: "careful",
        buttons: [
          { key: "settings", label: "Open Settings", tone: "primary" },
          { key: "later", label: "Not now", tone: "secondary" },
        ],
      });
      if (choice === "settings") Linking.openSettings();
      return null;
    }
    const opts = {
      base64: true,
      quality: 0.5,
      mediaTypes: ["images"] as ImagePicker.MediaType[],
    };

    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);

    if (result.canceled) return null;
    const asset = result.assets[0];
    if (!asset.base64) {
      await dialog.show({
        title: "Image could not be read",
        message: "That image could not be processed. Please choose a different photo.",
        mood: "sad",
      });
      return null;
    }
    return { base64: asset.base64, mime: asset.mimeType ?? undefined, uri: asset.uri };
  };

  // ── receipt scanning ─────────────────────────────────────
  // A clear read is saved straight away, with the photo attached as proof; the
  // Undo button on the confirmation is the safety net, because there is no
  // edit screen. A read that is missing the total or looks shaky is NOT saved:
  // it fills the form instead, so a wrong number never lands unseen.
  const pickAndScan = async (source: "camera" | "library") => {
    const photo = await pickPhoto(source);
    if (!photo) return;

    setScanning(true);
    try {
      const r = await scanReceipt(photo.base64, photo.mime ?? "image/jpeg");
      const shaky = r.confidence !== null && r.confidence < 0.6;

      if (r.amount && r.amount > 0 && !shaky && user) {
        const when = r.date ?? new Date();
        const category = r.category || "other";
        let receiptPath: string | undefined;
        let photoSaved = true;
        try {
          receiptPath = await uploadReceipt(user.id, photo.base64, photo.mime);
        } catch {
          photoSaved = false;
        }
        const { id } = await addTransaction(user.id, {
          amount: r.amount,
          type: "expense",
          category,
          note: r.merchant ?? "",
          date: when,
          receiptPath,
        });

        const lines = [
          `${fmt(r.amount)} · ${cat(category)?.label ?? category}${r.merchant ? ` · ${r.merchant}` : ""}`,
          `Dated ${fmtDate(when)}.`,
        ];
        // An old receipt is the case most likely to confuse someone: it counts
        // toward the balance but not this month's figures. Say so up front.
        if (!r.date) lines.push("The date could not be read, so it has been filed as today.");
        else if (!isThisMonth(when)) {
          lines.push(
            `This receipt is dated ${monthLabel(when)}, so it will not change your ${monthLabel(new Date())} spending.`
          );
        }
        lines.push(
          photoSaved
            ? "The receipt photo has been attached and can be viewed in History."
            : "The receipt photo could not be attached."
        );

        setScanning(false);
        const choice = await dialog.show({
          title: "Receipt saved",
          message: lines.join("\n"),
          mood: "party",
          buttons: [
            { key: "history", label: "View in History", tone: "primary" },
            { key: "undo", label: "Undo this entry", tone: "secondary" },
          ],
        });
        if (choice === "history") {
          router.navigate("/(tabs)/history");
        } else if (choice === "undo") {
          try {
            await deleteTransaction(user.id, id);
          } catch {
            await dialog.show({
              title: "Entry could not be removed",
              message: "Please open History and delete it from there.",
              mood: "sad",
            });
          }
        }
        return;
      }

      // Not saved: hand it to the person to check. The photo is kept so it is
      // still attached when they save.
      changeType("expense");
      setReceipt(photo);
      if (r.amount) setAmount(String(r.amount));
      if (r.category) setCategory(r.category);
      if (r.merchant) setNote(r.merchant);
      // Only override the date when the receipt actually had a legible one.
      // Otherwise today stands, which is what the field already shows.
      if (r.date) setDate(r.date);

      // Say what was and wasn't read, rather than a blanket "Scanned!". The
      // person can only check what they know to look at.
      const reasons: string[] = [];
      if (!r.amount) reasons.push("Kapy could not read the total.");
      if (!r.date) reasons.push("Kapy could not read the date, so it has been filed as today.");
      if (reasons.length === 0) reasons.push("The photo was difficult to read.");
      setScanning(false);
      await dialog.show({
        title: "Please review this receipt",
        message: `${reasons.join(" ")} This receipt has not been saved yet. Please review the details below, then tap Save.`,
        mood: "careful",
        buttons: [{ key: "ok", label: "Review details", tone: "primary" }],
      });
    } catch (e: any) {
      setScanning(false);
      await dialog.show({
        title: "Scan unsuccessful",
        message: e?.message ?? "The receipt could not be scanned. Please try again.",
        mood: "sad",
      });
    } finally {
      setScanning(false);
    }
  };

  const onScanPress = () => {
    Alert.alert("Scan a receipt", "Choose a source", [
      { text: "Take photo", onPress: () => pickAndScan("camera") },
      { text: "Choose from gallery", onPress: () => pickAndScan("library") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const attachPhoto = async (source: "camera" | "library") => {
    const photo = await pickPhoto(source);
    if (photo) setReceipt(photo);
  };

  const onAttachPress = () => {
    Alert.alert("Attach a receipt photo", "Choose a source", [
      { text: "Take photo", onPress: () => attachPhoto("camera") },
      { text: "Choose from gallery", onPress: () => attachPhoto("library") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const selected = cat(category);
  const isIncome = type === "income";
  // Money in is green, money out is clay. The amount surface carries that
  // meaning instead of being decoratively tinted.
  const accent = isIncome ? theme.income : theme.expense;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + theme.space.md }]}>
        <Text style={styles.screenTitle}>{isIncome ? "Log income" : "Log spending"}</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Segmented
          options={[
            { key: "expense", label: "Expense" },
            { key: "income", label: "Income" },
          ]}
          activeKey={type}
          onSelect={(k) => changeType(k as TxnType)}
        />

        {/* Amount — the one thing this screen is really for */}
        <View style={[styles.amountBox, { backgroundColor: accent + "14" }]}>
          <Text style={[styles.amountLabel, { color: accent }]}>
            {isIncome ? "AMOUNT RECEIVED" : "AMOUNT SPENT"}
          </Text>
          <View style={styles.amountRow}>
            <Text style={[styles.currency, { color: accent }]}>RM</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={theme.border}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
        </View>

        {/* Receipt scan — a solid card, not a dashed dropzone */}
        <Pressable
          style={({ pressed }) => [styles.scan, pressed && { opacity: 0.7 }]}
          onPress={onScanPress}
          disabled={scanning}
        >
          <View style={styles.scanIcon}>
            {scanning ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Ionicons name="scan-outline" size={19} color={theme.primary} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.scanTitle}>
              {scanning ? "Reading receipt…" : "Scan a receipt"}
            </Text>
            <Text style={styles.scanSub}>
              {scanning ? "Kapy is working it out" : "Kapy reads it and saves it for you"}
            </Text>
          </View>
          {!scanning && (
            <Ionicons name="chevron-forward" size={18} color={theme.muted} />
          )}
        </Pressable>

        <View style={styles.field}>
          <Text style={styles.label}>DESCRIPTION</Text>
          <TextInput
            style={styles.input}
            placeholder={isIncome ? "e.g. August salary" : "e.g. lunch with member"}
            placeholderTextColor={theme.muted}
            value={note}
            onChangeText={setNote}
          />
        </View>

        <View style={styles.field}>
          <DateField value={date} onChange={setDate} label="WHEN" />
        </View>

        <View style={styles.field}>
          <CategoryField
            value={category}
            onChange={setCategory}
            categories={categories}
          />

          {/* Needs / Wants comes from the category, it isn't a separate choice */}
          {!isIncome && !!selected && (
            <View style={styles.hint}>
              <Ionicons
                name={
                  selected.type === "savings"
                    ? "wallet-outline"
                    : selected.type === "needs"
                      ? "shield-checkmark-outline"
                      : "heart-outline"
                }
                size={14}
                color={theme.muted}
              />
              <Text style={styles.hintText}>
                {selected.type === "savings" ? (
                  <>
                    Goes to <Text style={styles.hintStrong}>Savings</Text>: set aside,
                    not spent
                  </>
                ) : (
                  <>
                    Counts as{" "}
                    <Text style={styles.hintStrong}>
                      {selected.type === "needs" ? "Needs" : "Wants"}
                    </Text>{" "}
                    in your 50/30/20 split
                  </>
                )}
              </Text>
            </View>
          )}
        </View>

        {/* Optional proof of purchase, kept with the transaction */}
        {!isIncome && (
          <View style={styles.field}>
            <Text style={styles.label}>RECEIPT PHOTO (OPTIONAL)</Text>
            {receipt ? (
              <View style={styles.scan}>
                <Image source={{ uri: receipt.uri }} style={styles.thumb} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.scanTitle}>Photo attached</Text>
                  <Text style={styles.scanSub}>Saved with this expense as proof</Text>
                </View>
                <Pressable
                  onPress={() => setReceipt(null)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Remove photo"
                >
                  <Ionicons name="close-circle" size={24} color={theme.muted} />
                </Pressable>
              </View>
            ) : (
              <Pressable
                style={({ pressed }) => [styles.scan, pressed && { opacity: 0.7 }]}
                onPress={onAttachPress}
                accessibilityRole="button"
              >
                <View style={styles.scanIcon}>
                  <Ionicons name="attach-outline" size={20} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.scanTitle}>Attach a photo</Text>
                  <Text style={styles.scanSub}>Keep the receipt as proof</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.muted} />
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>

      {/* Save sits on a bar of its own so it's always reachable */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + theme.space.sm }]}>
        <Pressable
          style={({ pressed }) => [styles.save, (saving || pressed) && { opacity: 0.75 }]}
          onPress={save}
          disabled={saving}
        >
          <Text style={styles.saveText}>
            {saving ? "Saving…" : isIncome ? "Save income" : "Save transaction"}
          </Text>
        </Pressable>
      </View>
      {dialog.element}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  header: { paddingHorizontal: theme.screenPadding, paddingBottom: theme.space.base },
  screenTitle: { fontSize: theme.size.title, fontWeight: "800", color: theme.text },
  content: {
    paddingHorizontal: theme.screenPadding,
    paddingBottom: theme.space.xl,
    gap: theme.space.base,
  },

  amountBox: {
    borderRadius: theme.radius.lg,
    paddingVertical: theme.space.xl,
    paddingHorizontal: theme.space.lg,
    alignItems: "center",
  },
  amountLabel: {
    fontSize: theme.size.caption,
    fontWeight: "800",
    letterSpacing: 1.1,
    opacity: 0.8,
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    marginTop: theme.space.sm,
  },
  currency: { fontSize: theme.size.title, fontWeight: "800" },
  amountInput: {
    fontSize: 42,
    fontWeight: "800",
    color: theme.text,
    letterSpacing: -1.5,
    minWidth: 120,
    padding: 0,
    textAlign: "left",
  },

  scan: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    backgroundColor: theme.card,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    borderWidth: 1,
    borderColor: theme.border,
    ...theme.shadowSm,
  },
  scanIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.primary + "1A",
    alignItems: "center",
    justifyContent: "center",
  },
  thumb: { width: 38, height: 38, borderRadius: 8, backgroundColor: theme.border },
  scanTitle: { fontSize: theme.size.body, fontWeight: "700", color: theme.text },
  scanSub: { fontSize: theme.size.caption, color: theme.muted, marginTop: 1 },

  // Every label on this screen now uses one style. It previously mixed
  // sentence case and uppercase micro-labels, which read as unfinished.
  field: { gap: theme.space.sm },
  label: {
    fontSize: theme.size.caption,
    fontWeight: "800",
    color: theme.muted,
    letterSpacing: 0.8,
  },
  input: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.base,
    paddingVertical: theme.space.base,
    fontSize: theme.size.body,
    color: theme.text,
  },

  hint: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: theme.space.xs },
  hintText: { flex: 1, fontSize: theme.size.caption, color: theme.muted },
  hintStrong: { fontWeight: "800", color: theme.text },

  footer: {
    paddingHorizontal: theme.screenPadding,
    paddingTop: theme.space.md,
    backgroundColor: theme.card,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  save: {
    backgroundColor: theme.primaryDark,
    borderRadius: theme.radius.md,
    paddingVertical: theme.space.base + 2,
    alignItems: "center",
    ...theme.shadowSm,
  },
  saveText: { color: theme.onDark, fontSize: theme.size.body, fontWeight: "800" },
});
