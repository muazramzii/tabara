import type { AlertButton, AlertOptions } from "react-native";

// Same call shape as React Native's Alert.alert, built on the browser's own
// dialogs, since react-native-web's Alert.alert is a no-op.
//   - no choice to make           → window.alert, then the one button's onPress
//   - one action plus a cancel    → window.confirm
//   - several actions             → window.prompt with a numbered list
function alert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions
) {
  const text = message ? `${title}\n\n${message}` : title;
  const cancel = buttons?.find((b) => b.style === "cancel");
  const actions = (buttons ?? []).filter((b) => b.style !== "cancel");

  if (actions.length <= 1 && !cancel) {
    window.alert(text);
    actions[0]?.onPress?.();
    return;
  }
  if (actions.length === 0) {
    window.alert(text);
    cancel?.onPress?.();
    return;
  }
  if (actions.length === 1) {
    const action = actions[0];
    const ok = window.confirm(`${text}\n\nOK: ${action.text ?? "OK"}`);
    (ok ? action : cancel)?.onPress?.();
    return;
  }

  const list = actions.map((b, i) => `${i + 1}. ${b.text}`).join("\n");
  const answer = window.prompt(`${text}\n\n${list}`, "1");
  const picked = actions[Number(answer) - 1];
  if (picked) picked.onPress?.();
  else {
    cancel?.onPress?.();
    options?.onDismiss?.();
  }
}

export const Alert = { alert };
