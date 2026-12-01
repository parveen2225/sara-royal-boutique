"use client";

// Firebase (customer accounts) for the browser. One Firebase app per page, created lazily on first use, so pages that
// never touch customer accounts never load Firebase. The web config is PUBLIC by design (it identifies the Firebase
// project; access is controlled by Firebase Auth and server-side token checks), so it lives in NEXT_PUBLIC_ variables.
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth, getAuth, type Auth } from "firebase/auth";
import { firebaseWebConfig as config, isCustomerAuthConfigured } from "./publicConfig";

export { isCustomerAuthConfigured };

const APP_NAME = "sara-royal-customers";
let auth: Auth | null = null;

export function getCustomerAuth(): Auth {
  if (auth) return auth;
  if (!isCustomerAuthConfigured()) throw new Error("Customer accounts are not configured");
  const existing = getApps().find((a) => a.name === APP_NAME);
  const app: FirebaseApp = existing ?? initializeApp(config, APP_NAME);
  try {
    // Remembered session in this browser (IndexedDB, falling back to localStorage). No popup/redirect code is loaded.
    auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  } catch {
    auth = getAuth(getApp(APP_NAME)); // already initialised (e.g. fast refresh)
  }
  // Local testing only: the free Firebase Auth Emulator (no real accounts are touched). Never in a production build.
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;
  if (emulator && process.env.NODE_ENV !== "production" && /^(localhost|127\.0\.0\.1):\d{2,5}$/.test(emulator) && !auth.emulatorConfig) {
    connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true });
  }
  auth.useDeviceLanguage();
  return auth;
}
