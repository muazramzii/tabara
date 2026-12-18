import { useCallback, useState, type ReactElement } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../../constants/theme";

const MASCOTS = {
  chill: require("../../assets/capy-chill.png"),
  careful: require("../../assets/capy-careful.png"),
  sad: require("../../assets/capy-sad.png"),
  party: require("../../assets/capy-party.png"),
};

// An in-app popup in the app's own style, used where the plain system alert
// looked out of place (the receipt flow). It works like Alert, but the choice
// comes back as a promise, which keeps the calling code in a straight line.

export type DialogButton = {
  /** Returned by `show` when this button is pressed. */
  key: string;
  label: string;
  /** primary: filled. secondary: outlined. destructive: filled in the danger colour. */
  tone?: "primary" | "secondary" | "destructive";
};

export type DialogConfig = {
  title: string;
  message: string;
  /** Which capybara to show. Defaults to the relaxed one. */
  mood?: keyof typeof MASCOTS;
  /** Defaults to a single "OK" button. */
  buttons?: DialogButton[];
};

/** What `show` resolves with when the dialog is closed without choosing, e.g. Android back. */
export const DIALOG_DISMISSED = "dismissed";

const OK: DialogButton[] = [{ key: "ok", label: "OK", tone: "primary" }];

/**
 * `show(config)` opens the dialog and resolves with the pressed button's key.
 * Render `element` once in the screen that calls it.
 */
export function useDialog(): {
  show: (config: DialogConfig) => Promise<string>;
  element: ReactElement;
} {
  const [open, setOpen] = useState<(DialogConfig & { resolve: (key: string) => void }) | null>(
    null
  );

  const show = useCallback(
    (config: DialogConfig) =>
      new Promise<string>((resolve) => {
        setOpen({ ...config, resolve });
      }),
    []
  );

  const close = (key: string) => {
    open?.resolve(key);
    setOpen(null);
  };

  const element = (
    <AppDialog
      config={open}
      onChoose={close}
      onDismiss={() => close(DIALOG_DISMISSED)}
    />
  );
  return { show, element };
}

function AppDialog({
  config,
  onChoose,
  onDismiss,
}: {
  config: DialogConfig | null;
  onChoose: (key: string) => void;
  onDismiss: () => void;
}) {
  const buttons = config?.buttons ?? OK;

  return (
    <Modal
      visible={config !== null}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Image
            source={MASCOTS[config?.mood ?? "chill"]}
            style={styles.capy}
            resizeMode="contain"
            accessibilityElementsHidden
          />
          <Text style={styles.title} accessibilityRole="header">
            {config?.title}
          </Text>
          <Text style={styles.message}>{config?.message}</Text>

          <View style={styles.actions}>
            {buttons.map((b) => {
              const tone = b.tone ?? "primary";
              return (
                <Pressable
                  key={b.key}
                  onPress={() => onChoose(b.key)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.button,
                    tone === "primary" && styles.primary,
                    tone === "destructive" && styles.destructive,
                    tone === "secondary" && styles.secondary,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={[styles.buttonText, tone === "secondary" && styles.secondaryText]}>
                    {b.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.xl,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: theme.card,
    borderRadius: theme.radius.lg,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.xl,
    alignItems: "center",
    ...theme.shadow,
  },
  capy: { width: 72, height: 72, marginBottom: theme.space.md },
  title: {
    fontSize: theme.size.title,
    fontWeight: "800",
    color: theme.text,
    textAlign: "center",
  },
  message: {
    fontSize: theme.size.body,
    color: theme.muted,
    textAlign: "center",
    lineHeight: 22,
    marginTop: theme.space.sm,
  },
  actions: { alignSelf: "stretch", gap: theme.space.sm, marginTop: theme.space.lg },
  button: {
    borderRadius: theme.radius.md,
    paddingVertical: theme.space.base,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "transparent",
  },
  primary: { backgroundColor: theme.primaryDark },
  destructive: { backgroundColor: theme.danger },
  secondary: { backgroundColor: "transparent", borderColor: theme.border },
  buttonText: { color: theme.onDark, fontSize: theme.size.body, fontWeight: "800" },
  secondaryText: { color: theme.text },
});
