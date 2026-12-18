// Starts the Expo dev server for one device at a time.
//
//   npm run phone   an iPhone or Android phone on the same Wi-Fi (scan the QR code)
//   npm run emu     the Android emulator on this PC (press "a")
//
// Why two modes: .env.local sets REACT_NATIVE_PACKAGER_HOSTNAME to the PC's name
// because Supabase rejects redirects to a LAN IP (see that file). A phone can
// resolve that name, but the emulator cannot ("Unable to resolve host"), so
// pressing "a" opened an address the emulator could not reach. Values already
// in the environment win over .env.local, so the emulator mode sets its own.
//
// Anything after the mode is passed to Expo, e.g. `npm run emu -- --port 8083`.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const mode = process.argv[2];
const extra = process.argv.slice(3);

const MODES = {
  phone: { env: {}, args: [], note: "phone mode: scan the QR code with Expo Go (same Wi-Fi as this PC)" },
  emu: {
    env: { REACT_NATIVE_PACKAGER_HOSTNAME: "localhost" },
    args: ["--localhost"],
    note: 'emulator mode: start the emulator first, then press "a" here',
  },
};

if (!MODES[mode]) {
  console.error("Usage: node scripts/start.mjs <phone|emu> [expo options]");
  process.exit(1);
}

const require = createRequire(import.meta.url);
const expoCli = require.resolve("expo/bin/cli");

console.log(`\n[tabara] ${MODES[mode].note}\n`);

const child = spawn(process.execPath, [expoCli, "start", ...MODES[mode].args, ...extra], {
  stdio: "inherit",
  env: { ...process.env, ...MODES[mode].env },
});

child.on("exit", (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
