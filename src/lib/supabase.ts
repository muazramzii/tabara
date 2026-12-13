import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import "react-native-url-polyfill/auto";

// Values live in .env (gitignored). The anon key is safe to ship inside the
// app — it's designed to be public. What actually protects the data is Row
// Level Security: every policy checks auth.uid(), so one user physically
// cannot read another's rows. Never put the service_role key here.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing Supabase config. Add EXPO_PUBLIC_SUPABASE_URL and " +
      "EXPO_PUBLIC_SUPABASE_ANON_KEY to .env, then restart with: npx expo start -c"
  );
}

// With web.output "static", Expo renders every page once in Node at build
// (and dev) time. There is no window there, and AsyncStorage's web backend is
// localStorage, so touching it crashes the render. On the server there is no
// user session to load anyway, so skip storage and timers entirely.
const isServerRender = Platform.OS === "web" && typeof window === "undefined";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: isServerRender ? undefined : AsyncStorage, // keeps users logged in between app reloads
    autoRefreshToken: !isServerRender,
    persistSession: !isServerRender,
    // On web the session can come back via a URL fragment; on native it can't.
    detectSessionInUrl: Platform.OS === "web" && !isServerRender,
  },
});

// Only refresh the access token while the app is in the foreground —
// background timers are unreliable on mobile and waste battery.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

export default supabase;
