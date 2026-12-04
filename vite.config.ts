import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  // React is used by the Privilege Path Puzzle (React Flow) and Cyber Dispatch.
  plugins: [react()],
  build: {
    rollupOptions: {
      // One static page per practice.
      input: { bits: "bits.html", jars: "jars.html", board: "board.html", chain: "chain.html", blastradius: "blastradius.html", briefing: "briefing.html", blindspots: "blindspots.html", cloud: "cloud.html", counterplay: "counterplay.html", defense: "defense.html", index: "index.html", "network-defense": "network-defense.html", orbit: "orbit.html", dispatch: "dispatch.html", patterns: "patterns.html", phishing: "phishing.html", "phishing-v2": "phishing-v2.html", "network-defense-v2": "network-defense-v2.html", "network-defense-v3": "network-defense-v3.html", ports: "ports.html", privilege: "privilege.html", queryhunt: "queryhunt.html", risks: "risks.html", rules: "rules.html", soc: "soc.html", stack: "stack.html", triage: "triage.html", patch: "patch.html", alerts: "alerts.html", forge: "forge.html", mfa: "mfa.html", shadowit: "shadowit.html", timeline: "timeline.html", access: "access.html", backup: "backup.html", vendor: "vendor.html", cleandesk: "cleandesk.html", wifi: "wifi.html", insider: "insider.html", comms: "comms.html", stillgreen: "stillgreen.html", puzzles: "puzzles.html", "learning-paths": "learning-paths.html", "learning-paths-initial": "learning-paths-initial.html" },
    },
  },
});
