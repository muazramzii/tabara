import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "../../constants/theme";
import { receiptUrl } from "../../lib/receipts";

// Full-screen view of one receipt photo. The photo sits in a private bucket, so
// this asks for a short-lived link each time it opens; nothing is cached by URL.
export function ReceiptViewer({
  path,
  onClose,
}: {
  /** The stored path, or null to keep the viewer closed. */
  path: string | null;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={path !== null}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {/* Keyed by path so each receipt starts from a clean loading state. */}
      {path !== null && <ReceiptScreen key={path} path={path} onClose={onClose} />}
    </Modal>
  );
}

function ReceiptScreen({ path, onClose }: { path: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    receiptUrl(path)
      .then((url) => live && setState({ url }))
      .catch(
        (e) => live && setState({ error: e?.message ?? "Couldn't open that receipt. Try again." })
      );
    return () => {
      live = false;
    };
  }, [path, attempt]);

  const retry = () => {
    setState({});
    setAttempt((a) => a + 1);
  };

  return (
    <View style={styles.screen}>
      <Pressable
        style={[styles.close, { top: insets.top + theme.space.md }]}
        onPress={onClose}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Close receipt"
      >
        <Ionicons name="close" size={26} color="#fff" />
      </Pressable>

      {state.error ? (
        <View style={styles.center}>
          <Text style={styles.message}>{state.error}</Text>
          <Pressable style={styles.retry} onPress={retry}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : state.url ? (
        <Image
          source={{ uri: state.url }}
          style={styles.image}
          resizeMode="contain"
          onError={() => setState({ error: "Couldn't load that photo. Try again." })}
          accessibilityLabel="Receipt photo"
        />
      ) : (
        <View style={styles.center}>
          <ActivityIndicator color="#fff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  image: { flex: 1, width: "100%" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: theme.space.xl },
  close: {
    position: "absolute",
    right: theme.space.base,
    zIndex: 2,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  message: { color: "#fff", fontSize: theme.size.body, textAlign: "center" },
  retry: {
    marginTop: theme.space.base,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  retryText: { color: "#fff", fontWeight: "700" },
});
