#!/usr/bin/env node
/**
 * Körs av cap-sync-after.cjs efter `npx cap sync ios`.
 * Android laddar den publicerade webbappen live (server.url). På iOS tas den
 * inställningen bort ur den genererade konfigurationen så att App Store-bygget
 * alltid kör webbkoden som följer med i appen.
 */
const fs = require("fs");
const path = require("path");

const DEFAULT_FILE = path.join(__dirname, "..", "ios", "App", "App", "capacitor.config.json");

function stripLiveServer(config) {
  const next = { ...config };
  if (next.server) {
    const { url, allowNavigation, ...rest } = next.server;
    if (Object.keys(rest).length > 0) next.server = rest;
    else delete next.server;
  }
  return next;
}

function run(file = DEFAULT_FILE) {
  if (!fs.existsSync(file)) {
    console.log("[patch-ios-config] ios-konfigurationen saknas – inget att ändra.");
    return false;
  }
  const config = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify(stripLiveServer(config), null, "\t") + "\n");
  console.log("[patch-ios-config] iOS kör den inbyggda webbkoden (server.url borttagen).");
  return true;
}

module.exports = { stripLiveServer, run };
if (require.main === module) run();
