// SPDX-License-Identifier: Apache-2.0
import { consoleEntry, type ConsoleEntry } from "./protocol/entry";

let cachedEntry: ConsoleEntry | undefined;

/**
 * Consume setup, invitation and team binding fragments once at browser boot.
 * Scrub the URL immediately and retain the parsed entry only in this tab's memory.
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
