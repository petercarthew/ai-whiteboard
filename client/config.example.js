// ── LLM API defaults ──────────────────────────────────────────────
// These values are used as fallback defaults only.
// At runtime, API settings can be overridden via the settings modal
// (Prompt button → API Settings section) without editing this file.
// Overrides are stored in localStorage under the key "llmConfig".
const ANTHROPIC_API_KEY = 'YOUR_ANTHROPIC_API_KEY_HERE';

// ── Firebase ──────────────────────────────────────────────────────
// Used for background logging of snap instructions (styleInstructions collection).
// Where to find these values:
//   Firebase console (console.firebase.google.com)
//   → your project → Project settings (gear icon) → General tab
//   → scroll to "Your apps" → select your Web app → SDK setup and configuration
//   → choose "Config" radio button → copy the firebaseConfig object values below.
// Leave as empty strings to disable logging without breaking anything else.
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID",
  measurementId: "YOUR_MEASUREMENT_ID"
};

// ── Storage ───────────────────────────────────────────────────────
// 'firestore' — save/load from Firestore (requires Firebase Auth)
// Sketches are stored in the 'sketches' Firestore collection.
const STORAGE_PROVIDER = 'firestore';
