// ── LLM API ───────────────────────────────────────────────────────
// The Anthropic/OpenAI API key is now stored server-side in .env —
// it is never sent from the client. Provider, model, and endpoint
// can still be overridden via the settings modal (Prompt button →
// API Settings section); overrides are stored in localStorage under
// the key "llmConfig".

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
  apiKey: "AIzaSyCur2tfCT8QDru5bqdzAzeyvo2xRTzfWY4",
  authDomain: "whiteboard-76053.firebaseapp.com",
  projectId: "whiteboard-76053",
  storageBucket: "whiteboard-76053.firebasestorage.app",
  messagingSenderId: "877298123981",
  appId: "1:877298123981:web:490ef882b9e70ba79a9584",
  measurementId: "G-86X3CPV1JV"
};
// ── Storage ───────────────────────────────────────────────────────
// 'firestore' — save/load from Firestore (requires Firebase Auth)
// Sketches are stored in the 'sketches' Firestore collection.
const STORAGE_PROVIDER = 'firestore';
