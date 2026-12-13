import { StyleSheet, Text, TextInput } from "react-native";

// Maps fontWeight → the matching Nunito font file
const FAMILY: Record<string, string> = {
  "400": "Nunito_400Regular",
  normal: "Nunito_400Regular",
  "500": "Nunito_500Medium",
  "600": "Nunito_600SemiBold",
  "700": "Nunito_700Bold",
  bold: "Nunito_700Bold",
  "800": "Nunito_800ExtraBold",
  "900": "Nunito_800ExtraBold",
};

const familyFor = (weight?: string | number) =>
  FAMILY[String(weight ?? "400")] ?? "Nunito_400Regular";

function patch(Comp: any) {
  if (!Comp || Comp.__nunito || typeof Comp.render !== "function") return;
  const oldRender = Comp.render;
  // Adjust the props going IN, not the element coming out. On web,
  // react-native-web's render already returns a DOM <span>/<input> whose
  // style is a resolved CSS object; wrapping that in an array crashes the
  // browser ("Failed to set an indexed property on CSSStyleDeclaration").
  // The incoming props still take React Native style arrays on every platform.
  Comp.render = function (props: any, ...rest: any[]) {
    const flat = StyleSheet.flatten(props?.style) || {};
    if (flat.fontFamily) return oldRender.call(this, props, ...rest); // respect any explicit font
    const style = [{ fontFamily: familyFor(flat.fontWeight) }, props?.style];
    return oldRender.call(this, { ...props, style }, ...rest);
  };
  Comp.__nunito = true;
}

// Makes ALL <Text>/<TextInput> use Nunito, picking the right weight automatically.
export function setupFonts() {
  patch(Text);
  patch(TextInput);
}