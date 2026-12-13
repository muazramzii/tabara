// Native: the real thing. The web version lives in alert.web.ts, because
// react-native-web's Alert.alert does nothing at all — every error, warning
// and "are you sure?" in the app was silently dropped in the browser.
export { Alert } from "react-native";
