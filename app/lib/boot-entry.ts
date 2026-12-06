// SPDX-License-Identifier: Apache-2.0
import { consoleEntry, type ConsoleEntry } from "./protocol/entry";

let cachedEntry: ConsoleEntry | undefined;

/**
 * Consume `#setup-token` or `#organization=...&invitation=...` once at browser
 * boot, scrubbing the fragment immediately from the location bar while holding
 * the parsed capability in memory only.
 */
export function getBootEntry(): ConsoleEntry {
  if (typeof window === "undefined") {
    return { kind: "account", invalidLink: false };
  }
  if (!cachedEntry) {
    cachedEntry = consoleEntry(new URL(window.location.href), (path) => {
      window.history.replaceState(null, "", path);
    });
  }
  return cachedEntry;
}

export function clearBootSetupToken() {
  if (cachedEntry && cachedEntry.kind === "operator") {
    cachedEntry.setupToken = undefined;
  }
}
