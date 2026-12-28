"use client";

import { useSyncExternalStore } from "react";
import {
  readPhoneGames,
  serverPhoneGames,
  subscribePhoneGames,
} from "@/lib/phoneGames";

/** The games this browser is keeping. Empty while the page hydrates. */
export function usePhoneGames() {
  return useSyncExternalStore(
    subscribePhoneGames,
    readPhoneGames,
    serverPhoneGames,
  );
}
