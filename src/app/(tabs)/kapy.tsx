import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
  type ScrollViewInstance
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProgressBar } from "../../components/ui/cards";
import { useDialog } from "../../components/ui/app-dialog";
import { ProposalCardView } from "../../components/ui/proposal-card";
import { RichText } from "../../components/ui/rich-text";
import { TAB_BAR_HEIGHT, theme } from "../../constants/theme";
import { askKapy, confirmKapyTransaction, scanReceipt } from "../../lib/ai";
import { useAuth } from "../../lib/auth-context";
import { deleteTransaction } from "../../lib/db";
import { useFinance } from "../../lib/finance-context";
import { cat, fmt, isThisMonth } from "../../lib/format";
import {
  addReply,
  canCancel,
  historyForServer,
  isMapsSearchUrl,
  updateCard,
  type ChatMessage,
  type ProposalCard,
} from "../../lib/kapy-chat";
import { loadKapyChat, saveKapyChat } from "../../lib/kapy-storage";
import { documentProblem, pickDocument } from "../../lib/pick-document";
import { saveScan } from "../../lib/scan-save";
import { isClearRead, isPdfFile, type ScanFile } from "../../lib/scan-rules";

const capyAvatar = require("../../assets/capy-chill.png");

const QUICK_REPLIES = [
  "How am I doing this month?",
  "Any saving tips?",
  "Where's my money going?",
  "Can I afford to eat out?",
];

/**
 * Live spending summary, rendered from the finance context rather than parsed
 * out of Kapy's reply. Same shape as the reference design's card, but it is
 * always the real number.
 */
function SpendingReview() {
  const { derived, transactions } = useFinance();
  const { income, spent, saved, budget, savingsGoal } = derived;

  const expensesMonth = transactions.filter(
    (t) => t.type === "expense" && t.category !== "savings" && isThisMonth(t.date)
  );
  const needs = expensesMonth
    .filter((t) => cat(t.category)?.type === "needs")
    .reduce((s, t) => s + t.amount, 0);
  const wants = expensesMonth
    .filter((t) => cat(t.category)?.type === "wants")
    .reduce((s, t) => s + t.amount, 0);
  const used = budget > 0 ? Math.round((spent / budget) * 100) : 0;

  if (income <= 0) return null;

  return (
    <View style={styles.review}>
      <View style={styles.reviewHead}>
        <View style={styles.reviewRing}>
          <Text style={styles.reviewPct}>{used}%</Text>
          <Text style={styles.reviewPctLabel}>USED</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.reviewTitle}>Spending Review</Text>
          <Text style={styles.reviewSub}>Budget utilisation this month</Text>
        </View>
      </View>

      <ProgressBar
        pct={used}
        color={used > 100 ? theme.danger : used > 80 ? theme.warning : theme.accent}
        height={7}
      />

      <View style={styles.reviewRows}>
        {[
          { icon: "cart-outline" as const, label: "Needs", value: needs },
          { icon: "heart-outline" as const, label: "Wants", value: wants },
          { icon: "wallet-outline" as const, label: "Savings", value: saved },
        ].map((r) => (
          <View key={r.label} style={styles.reviewRow}>
            <Ionicons name={r.icon} size={16} color={theme.muted} />
            <Text style={styles.reviewLabel}>{r.label}</Text>
            <Text style={styles.reviewValue}>{fmt(r.value)}</Text>
          </View>
        ))}
      </View>

      {savingsGoal > 0 && (
        <Text style={styles.reviewFoot}>Savings goal: {fmt(savingsGoal)}</Text>
      )}
    </View>
  );
}

// The chat (messages and the server's conversation context) lives in this
// screen's state. Keying it by the signed-in account means a different account
// always gets a brand-new conversation, never the previous person's messages.
// What Kapy can see of the data is settled on the server by the caller's own
// token, so this is about not showing one person's chat to another.
export default function Kapy() {
  const { user } = useAuth();
  return <KapyChat key={user?.id ?? "signed-out"} userId={user?.id} />;
}

const GREETING: ChatMessage = {
  role: "model",
  text: "Hey, I'm Kapy 🦫 your money buddy. Ask me anything, or tap a quick question below 👇",
};

function KapyChat({ userId }: { userId?: string }) {
  const { refreshProfile } = useFinance();
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const [scanning, setScanning] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // False until the saved conversation has been read, so the greeting can never
  // be written over it and nothing is sent before it is in place.
  const [hydrated, setHydrated] = useState(!userId);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // What the server asked us to remember about the conversation (which period
  // and category it was about). Opaque to this screen: it is handed back as it
  // arrived, and holds no amounts or text. A ref, so a reply that lands between
  // two renders is never lost.
  const contextRef = useRef<Record<string, unknown> | null>(null);

  // Bring back this account's conversation from the phone.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    loadKapyChat(userId).then((stored) => {
      if (!alive) return;
      if (stored) {
        contextRef.current = stored.context;
        setMessages(stored.messages);
      }
      setHydrated(true);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  // Keep it there as the conversation changes.
  useEffect(() => {
    if (!userId || !hydrated) return;
    void saveKapyChat(userId, messages, contextRef.current);
  }, [userId, hydrated, messages]);

  const clearChat = async () => {
    const pick = await dialog.show({
      title: "Clear this chat?",
      message: "The conversation will be removed from this phone. Your transactions are not affected.",
      mood: "careful",
      buttons: [
        { key: "clear", label: "Clear chat", tone: "destructive" },
        { key: "keep", label: "Keep chat", tone: "secondary" },
      ],
    });
    if (pick !== "clear") return;
    contextRef.current = null;
    setMessages([GREETING]);
  };

  // Card ids with a confirmation in flight, so a double tap cannot send two.
  const confirming = useRef(new Set<string>());

  /** Sends the conversation and shows Kapy's answer, or a safe error. */
  const ask = async (conversation: ChatMessage[]) => {
    try {
      const out = await askKapy(historyForServer(conversation), contextRef.current);
      contextRef.current = out.context;
      setMessages((m) => addReply(m, out));
      // Kapy changed the profile name: reload it so Home and Profile show the new one.
      if (out.nameChanged) void refreshProfile();
    } catch (e: any) {
      // Messages from the data layer are already safe to show (see lib/errors.ts).
      setMessages((m) => [
        ...m,
        { role: "model", text: "⚠️ " + (e?.message ?? "Something went wrong. Please try again.") },
      ]);
    }
  };

  const sendMessage = async (text: string) => {
    const t = text.trim();
    if (!t || loading || !hydrated) return;
    const next: ChatMessage[] = [...messages, { role: "user", text: t }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      await ask(next);
    } finally {
      setLoading(false);
    }
  };

  /** Opens a Maps search. Only the address the server builds is ever opened. */
  const openMaps = async (url: string) => {
    try {
      if (!isMapsSearchUrl(url)) throw new Error("not a maps link");
      await Linking.openURL(url);
    } catch {
      await dialog.show({
        title: "Maps could not be opened",
        message: "Your phone could not open Google Maps. Please check that a browser or the Maps app is installed, then try again.",
        mood: "sad",
      });
    }
  };

  /** The person tapped Confirm. Saves through the server, then shows what the database stored. */
  const confirmCard = async (card: ProposalCard) => {
    const id = card.data.requestId;
    if (confirming.current.has(id)) return;
    confirming.current.add(id);
    setMessages((m) => updateCard(m, id, (c) => ({ ...c, state: "saving", error: undefined })));
    try {
      const r = await confirmKapyTransaction(card.data);
      setMessages((m) =>
        updateCard(m, id, (c) => ({
          ...c,
          state: r.status === "recorded" ? "saved" : "already_saved",
          saved: r.transaction ?? undefined,
        }))
      );
    } catch (e: any) {
      setMessages((m) =>
        updateCard(m, id, (c) => ({
          ...c,
          state: "failed",
          error: (e?.message ?? "Couldn't save that.") + " Nothing was saved.",
        }))
      );
    } finally {
      confirming.current.delete(id);
    }
  };

  const cancelCard = (id: string) =>
    setMessages((m) => (canCancel(m, id) ? updateCard(m, id, (c) => ({ ...c, state: "cancelled" })) : m));

  /** Adds a line from Kapy without asking the server: the result of something done on the phone. */
  const say = (text: string) => setMessages((m) => [...m, { role: "model", text }]);

  /**
   * A receipt, payslip or transfer notice, as a photo or a PDF. It is read by
   * the same scan-receipt function the Add screen uses. A clear read is saved
   * straight away, with the file attached as proof and shown in History. A
   * shaky or incomplete read is not: it is handed to Kapy, which proposes an
   * entry for the person to confirm.
   */
  const processFile = async (file: ScanFile, shown: ChatMessage) => {
    const withFile: ChatMessage[] = [...messages, shown];
    setMessages(withFile);
    setScanning(true);

    try {
      const r = await scanReceipt(file.base64, file.mime ?? "image/jpeg");

      if (isClearRead(r) && r.amount && userId) {
        const saved = await saveScan(userId, file, r);
        setScanning(false);
        const choice = await dialog.show({
          title: saved.title,
          message: saved.lines.join("\n"),
          mood: "party",
          buttons: [
            { key: "history", label: "View in History", tone: "primary" },
            { key: "undo", label: "Undo this entry", tone: "secondary" },
          ],
        });
        if (choice === "undo") {
          try {
            await deleteTransaction(userId, saved.id);
            say("I removed that entry. Nothing was saved.");
          } catch {
            say(`${saved.title}. ${saved.lines.join(" ")} It could not be removed here, so please delete it from History.`);
          }
        } else {
          say(`${saved.title}. ${saved.lines.join(" ")}`);
          if (choice === "history") router.navigate("/(tabs)/history");
        }
        return;
      }

      const label = cat(r.category)?.label ?? r.category;
      // Pass the document's own date along in YYYY-MM-DD so Kapy files it on the
      // day it happened. Without this every scan lands as today.
      const isoDate = r.date
        ? `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, "0")}-${String(
            r.date.getDate()
          ).padStart(2, "0")}`
        : "";
      // The merchant name is text read off a document, so it is kept inside a
      // labelled block rather than woven into the sentence asking Kapy to record
      // something. Interpolated mid-sentence, a crafted document reads as part of
      // the request; fenced off, it reads as a value. The server strips the
      // delimiters from it, so the block can't be closed early.
      const income = r.type === "income";
      const text = r.amount
        ? (income
            ? "I just scanned a document showing money I received. Please record it as income for me.\n"
            : "I just scanned a receipt. Please record it for me.\n") +
          `<<RECEIPT>>\n` +
          `type: ${r.type}\n` +
          `amount: RM ${r.amount.toFixed(2)}\n` +
          `category: ${label}\n` +
          (isoDate ? `date: ${isoDate}\n` : "") +
          (r.merchant ? `merchant: ${r.merchant}\n` : "") +
          `<</RECEIPT>>`
        : "I scanned a document but the amount wasn't readable. What should I do?";

      const next: ChatMessage[] = [...withFile, { role: "user", text }];
      setMessages(next);
      setScanning(false);
      setLoading(true);
      await ask(next);
    } catch (e: any) {
      say("Sorry, that file could not be scanned. " + (e?.message ?? "Please try again."));
    } finally {
      setScanning(false);
      setLoading(false);
    }
  };

  const attachPhoto = async (source: "camera" | "library") => {
    const perm =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      // iOS asks only once; after a refusal the only way back is Settings.
      const choice = await dialog.show({
        title: "Permission required",
        message:
          source === "camera"
            ? "Camera access is turned off. Please allow it in Settings to photograph a document."
            : "Photo access is turned off. Please allow it in Settings to choose a document.",
        mood: "careful",
        buttons: [
          { key: "settings", label: "Open Settings", tone: "primary" },
          { key: "later", label: "Not now", tone: "secondary" },
        ],
      });
      if (choice === "settings") Linking.openSettings();
      return;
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

    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset.base64) {
      await dialog.show({
        title: "Image could not be read",
        message: "That image could not be processed. Please choose a different photo.",
        mood: "sad",
      });
      return;
    }
    // Show the photo straight away so the chat feels responsive.
    await processFile(
      { base64: asset.base64, mime: asset.mimeType ?? undefined, uri: asset.uri },
      { role: "user", text: "", image: asset.uri }
    );
  };

  const attachDocument = async () => {
    const picked = await pickDocument();
    if (!picked.ok) {
      if (picked.reason !== "canceled") await dialog.show({ ...documentProblem(picked.reason), mood: "sad" });
      return;
    }
    const f = picked.file;
    await processFile(f, {
      role: "user",
      text: isPdfFile(f) ? `Attached a PDF: ${f.name ?? "document"}` : "",
      image: isPdfFile(f) ? undefined : f.uri,
    });
  };

  // Our own dialog rather than Alert.alert (Android shows at most three
  // buttons), with a pause so iOS can finish closing it before a picker opens.
  const onAttachPress = async () => {
    const pick = await dialog.show({
      title: "Attach a receipt or document",
      message: "Receipts, payslips and transfer notices are saved for you.",
      mood: "chill",
      buttons: [
        { key: "camera", label: "Take photo", tone: "primary" },
        { key: "library", label: "Choose from gallery", tone: "secondary" },
        { key: "file", label: "Choose a PDF or file", tone: "secondary" },
        { key: "cancel", label: "Cancel", tone: "secondary" },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve, 450));
    if (pick === "camera" || pick === "library") await attachPhoto(pick);
    else if (pick === "file") await attachDocument();
  };

  const busy = loading || scanning || !hydrated;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      // "padding" on Android too, not just iOS. Android used to handle this
      // itself via windowSoftInputMode="adjustResize", but under the
      // edge-to-edge display that Expo now enables by default, Android 15+
      // ignores adjustResize — the window no longer shrinks, so the composer
      // stayed put and the keyboard covered it. Leaving behavior undefined
      // meant this component did nothing at all on Android.
      behavior="padding"
      // This screen already stops at the top of the tab bar, so on iOS the
      // overlap with the keyboard is measured correctly without an offset;
      // adding the tab bar height left a gap of that size above the keyboard.
      // Android keeps the offset it had: not re-checked on a device.
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : TAB_BAR_HEIGHT}
    >
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + theme.space.sm }]}>
        <Image source={capyAvatar} style={styles.headerAvatar} />
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Financial Assistant</Text>
          <View style={styles.statusRow}>
            <View style={styles.online} />
            <Text style={styles.headerSub}>Kapy · sees your real spending</Text>
          </View>
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.clearBtn,
            (pressed || busy || messages.length <= 1) && { opacity: 0.4 },
          ]}
          onPress={clearChat}
          disabled={busy || messages.length <= 1}
          accessibilityLabel="Clear chat"
        >
          <Ionicons name="trash-outline" size={20} color={theme.primary} />
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.messages}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <SpendingReview />

        {messages.map((m, i) => (
          <View key={i} style={styles.block}>
          <View
            style={[styles.row, m.role === "user" ? styles.rowRight : styles.rowLeft]}
          >
            {m.role === "model" && <Image source={capyAvatar} style={styles.avatar} />}
            <View
              style={[
                styles.bubble,
                m.role === "user" ? styles.userBubble : styles.kapyBubble,
                !!m.image && styles.photoBubble,
              ]}
            >
              {!!m.image && (
                <Image
                  source={{ uri: m.image }}
                  style={styles.photo}
                  resizeMode="cover"
                  accessibilityLabel="Attached receipt"
                />
              )}
              {!!m.text.trim() && (
              <RichText
                text={m.text}
                style={
                  m.role === "user"
                    ? { ...styles.bubbleText, ...styles.userText }
                    : styles.bubbleText
                }
                bulletColor={m.role === "user" ? theme.onDarkMuted : theme.primary}
              />
              )}
            </View>
          </View>
          {!!m.link && (
            <Pressable
              onPress={() => openMaps(m.link!.url)}
              style={({ pressed }) => [styles.mapsButton, pressed && { opacity: 0.85 }]}
              accessibilityRole="link"
              accessibilityLabel={m.link.label}
            >
              <Ionicons name="location" size={18} color={theme.onDark} />
              <Text style={styles.mapsButtonText}>{m.link.label}</Text>
              <Ionicons name="open-outline" size={16} color={theme.onDark} />
            </Pressable>
          )}
          {!!m.card && (
            <ProposalCardView
              card={m.card}
              onConfirm={() => confirmCard(m.card!)}
              onCancel={() => cancelCard(m.card!.data.requestId)}
            />
          )}
          </View>
        ))}

        {loading && (
          <View style={[styles.row, styles.rowLeft]}>
            <Image source={capyAvatar} style={styles.avatar} />
            <View style={[styles.bubble, styles.kapyBubble, styles.typing]}>
              <ActivityIndicator size="small" color={theme.accent} />
              <Text style={styles.typingText}>Kapy is checking your numbers…</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Quick chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        {QUICK_REPLIES.map((q) => (
          <Pressable
            key={q}
            style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}
            onPress={() => sendMessage(q)}
            disabled={busy}
          >
            <Text style={styles.chipText}>{q}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.inputBar}>
        <Pressable
          style={({ pressed }) => [styles.attachBtn, (busy || pressed) && { opacity: 0.5 }]}
          onPress={onAttachPress}
          disabled={busy}
          accessibilityLabel="Attach a receipt or document"
        >
          {scanning ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : (
            <Ionicons name="attach" size={22} color={theme.primary} />
          )}
        </Pressable>

        <TextInput
          style={styles.input}
          placeholder="Type your message..."
          placeholderTextColor={theme.muted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => sendMessage(input)}
          returnKeyType="send"
          multiline
        />

        <Pressable
          style={[styles.sendBtn, (busy || !input.trim()) && { opacity: 0.4 }]}
          onPress={() => sendMessage(input)}
          disabled={busy || !input.trim()}
          accessibilityLabel="Send message"
        >
          <Ionicons name="arrow-up" size={20} color={theme.onDark} />
        </Pressable>
      </View>
      {dialog.element}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  clearBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.accentSoft,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    paddingHorizontal: theme.screenPadding,
    paddingBottom: theme.space.md,
    backgroundColor: theme.card,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  headerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accentSoft },
  headerTitle: { fontSize: theme.size.section, fontWeight: "800", color: theme.text },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 },
  online: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.income },
  headerSub: { fontSize: theme.size.caption, color: theme.muted },

  messages: {
    padding: theme.space.base,
    paddingBottom: theme.space.lg,
    gap: theme.space.sm,
  },

  review: {
    backgroundColor: theme.card,
    borderRadius: theme.radius.lg,
    padding: theme.space.base,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: theme.space.sm,
    ...theme.shadowSm,
  },
  reviewHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    marginBottom: theme.space.md,
  },
  reviewRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: theme.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  reviewPct: { fontSize: theme.size.label, fontWeight: "800", color: theme.text },
  reviewPctLabel: { fontSize: 8, fontWeight: "800", color: theme.muted, letterSpacing: 0.5 },
  reviewTitle: { fontSize: theme.size.body, fontWeight: "800", color: theme.text },
  reviewSub: { fontSize: theme.size.caption, color: theme.muted, marginTop: 1 },
  reviewRows: { marginTop: theme.space.md, gap: theme.space.sm },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: theme.space.sm },
  reviewLabel: { flex: 1, fontSize: theme.size.label, color: theme.text },
  reviewValue: { fontSize: theme.size.label, fontWeight: "800", color: theme.text },
  reviewFoot: {
    fontSize: theme.size.caption,
    color: theme.muted,
    marginTop: theme.space.md,
  },

  block: { gap: theme.space.sm },
  row: { flexDirection: "row", alignItems: "flex-end", gap: theme.space.sm },
  rowLeft: { justifyContent: "flex-start" },
  rowRight: { justifyContent: "flex-end" },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: theme.accentSoft },
  mapsButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
    marginLeft: 30 + theme.space.sm,
    marginTop: theme.space.sm,
    paddingHorizontal: theme.space.base,
    paddingVertical: theme.space.md,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.primary,
  },
  mapsButtonText: { fontSize: theme.size.body, fontWeight: "700", color: theme.onDark },
  bubble: { maxWidth: "78%", paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18 },
  kapyBubble: {
    backgroundColor: theme.accentSoft,
    borderBottomLeftRadius: 6,
  },
  userBubble: { backgroundColor: theme.primaryDark, borderBottomRightRadius: 6 },
  bubbleText: { fontSize: theme.size.body, color: theme.text, lineHeight: 21 },
  photoBubble: { padding: 4 },
  photo: { width: 190, height: 240, borderRadius: 14 },
  userText: { color: "#fff" },
  typing: { flexDirection: "row", alignItems: "center", gap: theme.space.sm },
  typingText: { fontSize: theme.size.label, color: theme.muted },

  // flexShrink 0: otherwise the open keyboard squashes the chips until their
  // labels are clipped away.
  chipsScroll: { maxHeight: 50, flexGrow: 0, flexShrink: 0 },
  chips: { paddingHorizontal: theme.space.md, paddingBottom: theme.space.sm, gap: theme.space.sm },
  chip: {
    backgroundColor: theme.card,
    borderRadius: 18,
    paddingHorizontal: theme.space.base,
    paddingVertical: theme.space.sm + 1,
    borderWidth: 1,
    borderColor: theme.border,
  },
  chipText: { fontSize: theme.size.label, fontWeight: "700", color: theme.primaryDark },

  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: theme.space.md,
    padding: theme.space.md,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    backgroundColor: theme.card,
  },
  input: {
    flex: 1,
    maxHeight: 110,
    backgroundColor: theme.bg,
    borderRadius: 22,
    paddingHorizontal: theme.space.base,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.md,
    fontSize: theme.size.body,
    color: theme.text,
    borderWidth: 1,
    borderColor: theme.border,
  },
  attachBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.bg,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
