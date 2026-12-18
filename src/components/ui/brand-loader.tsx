import { useEffect, useState } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import { theme } from "../../constants/theme";

const capy = require("../../assets/capy-chill.png");

/**
 * Shown while fonts load and while the saved session is restored. No text on
 * purpose: the fonts are not ready during the first of those two waits.
 */
export function BrandLoader() {
  return (
    <View style={styles.screen}>
      <Image source={capy} style={styles.logo} resizeMode="contain" accessibilityLabel="Tabara" />
      <LoadingDots />
    </View>
  );
}

/** Three dots that hop one after another, so the wait visibly isn't frozen. */
function LoadingDots() {
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));

  useEffect(() => {
    const hop = (dot: Animated.Value) =>
      Animated.sequence([
        Animated.timing(dot, { toValue: 1, duration: 280, useNativeDriver: true }),
        Animated.timing(dot, { toValue: 0, duration: 280, useNativeDriver: true }),
      ]);
    const loop = Animated.loop(Animated.stagger(140, dots.map(hop)));
    loop.start();
    return () => loop.stop();
  }, [dots]);

  return (
    <View style={styles.dots} accessibilityRole="progressbar" accessibilityLabel="Loading">
      {dots.map((dot, i) => (
        <Animated.View
          key={i}
          style={[
            styles.dot,
            {
              opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
              transform: [
                { translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.bg,
    gap: 24,
  },
  logo: { width: 180, height: 180 },
  dots: { flexDirection: "row", gap: 10, paddingTop: 10 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.primary },
});
