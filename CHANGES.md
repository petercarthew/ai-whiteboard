# Session Change Log

Changes made during the development session (April 2026).
All commits are on the `main` branch.

---

## 1. Real-Time Collaboration

**Problem:** There was no way for the whiteboard owner to grant drawing access to viewers.

**Changes:**
- Added an in-memory room map on the server (`_rooms`) tracking every participant's role (`owner` / `write` / `read`) and socket ID.
- Owner can click **Allow drawing** inside the Collaborate panel to toggle write access for all viewers, and can revoke it at any time.
- Server emits `grant-write` / `revoke-write` to all room members; client re-enables or disables the canvas accordingly.
- `write-granted` handler calls `setTool('pen')` so the viewer's cursor and tool state activate immediately.

**Bug fixes:**
- Viewer strokes only showed as single dots — fixed by broadcasting every `draw(e)` segment rather than only the final stroke.
- Canvas placeholder text ("Draw anything…") persisted on the viewer's screen — fixed by clearing the canvas and setting `_canvasHasContent = true` on the first incoming remote stroke.
- Viewers had no way to leave a session — added an inline **Leave** button directly inside the yellow viewer banner.
- Duplicate placeholder text appeared on canvas resize — fixed by only preserving `imageData` when `_canvasHasContent` is true.

**Files:** `server/index.js`, `client/collaboration.js`, `client/js/canvas.js`

---

## 2. Firebase Auth (Email / Password + Google OAuth)

**Problem:** The app used Google Identity Services (GIS) for auth, which was being deprecated, and only supported Google Sign-In with no email/password option.

**Changes:**
- Removed Google Identity Services SDK; replaced with Firebase Auth (compat SDK).
- Added a full **auth modal** with two tabs: Sign In and Create Account.
  - Email / password sign-in and registration.
  - Password strength indicator (weak / fair / strong).
  - "Show/Hide" password toggle.
  - Forgot password (sends Firebase reset email).
  - Google OAuth via `signInWithPopup`.
- Anonymous sign-in used as a silent fallback so style-learning still works without an account.
- `onAuthStateChanged` drives all UI updates; `firebase.auth().getIdToken()` adds a Bearer token to every `/api/snap` request.
- User avatar initial shown when no profile photo is available.

**Files:** `client/auth-modal.js` (new), `client/auth.js`, `client/firebase.js`, `client/js/auth-ui.js`, `client/css/auth.css`

---

## 3. Firestore Sketch Storage

**Problem:** Sketches were stored in Google Drive (`appDataFolder`), which required a separate OAuth scope and was becoming a maintenance burden.

**Changes:**
- Replaced `DriveStorage` entirely with a new `SketchStorage` module backed by Firestore.
- Each sketch is a document in the `sketches` collection: `{ ownerId, name, canvasDataUrl, createdAt, updatedAt, collaborators, collaboratorRoles }`.
- `list()` runs two parallel queries (owned + collaborator) and merges/sorts client-side to avoid needing a composite Firestore index.
- `create`, `save`, `load`, `rename`, `remove` operations all use the Firebase compat SDK.
- Auto-save triggers 2 seconds after the last stroke when signed in.
- The most recent sketch is loaded automatically on sign-in.

**Files:** `client/sketch-storage.js` (new), `client/js/auth-ui.js`, `client/config.js`

---

## 4. Server-Side Auth Middleware

**Problem:** The `/api/snap` endpoint was open — any request could use the server's Anthropic key without authentication.

**Changes:**
- Added Firebase Admin SDK initialisation in `server/middleware/auth.js` with graceful degradation when `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` env vars are absent.
- `requireAuth` middleware verifies the Bearer token via `admin.auth().verifyIdToken()` and attaches `req.user`.
- Applied `requireAuth` to the `/api/snap` route.

**Files:** `server/middleware/auth.js` (new), `server/routes/snap.js`

---

## 5. Named Presence in Collaboration

**Problem:** Collaborators joined as anonymous sockets; there was no participant list or identity.

**Changes:**
- Added an `authenticate` event to the Socket.io server that accepts a Firebase ID token, verifies it, and creates or joins a room with the user's display name.
- Participant panel in the Collaborate dropdown shows each user's avatar initial, display name, and role badge (Owner / Writer / Viewer).
- Active room code is persisted to Firestore (`users/{uid}.preferences.activeRoomCode`) and restored on next sign-in.

**Files:** `server/index.js`, `client/collaboration.js`

---

## 6. Firestore Security Rules

Added `firestore.rules` covering:
- `users/{uid}` — owner read/write only.
- `sketches/{id}` — owner full control; collaborators can read and update canvas data.
- `rooms/{code}` — authenticated users can create; members can read/update.
- `styleInstructions`, `styleGuidelines`, `snapFeedback` — existing learning collections.

**File:** `firestore.rules` (new, must be published via Firebase Console)

---

## 7. User Preferences Persistence

**Changes:**
- On sign-in, user preferences are loaded from `users/{uid}.preferences` in Firestore and applied: active preset, learning strategy, manual guidelines, LLM config, contribute-to-shared toggle.
- Preferences are debounced-saved back to Firestore 1 second after any change.

**File:** `client/js/init.js`

---

## 8. Auth UI Visibility Fix

**Problem:** The Sign In / Sign Out buttons were hard to find because the auth area could overflow off-screen at narrower viewports.

**Changes:**
- Applied `overflow-x: auto` to the toolbar and `flex-shrink: 0` to the auth area so it was never pushed off screen.
- Made the Sign In button prominent with an indigo filled style (`#5b6af0` background).

**Files:** `client/css/auth.css`, `client/css/toolbar.css`

---

## 9. Toolbar — "More" Dropdown (Initial Collapse)

**Problem:** The toolbar had 20+ items and was crowded.

**Changes:**
- Moved six secondary items (Prompt, Mode label, Guidelines, Feedback indicator, Feedback history, Show guide) into a single **⋯ More** dropdown button.
- All element IDs preserved so existing JS continues to work unchanged.
- More panel uses `position: fixed` with JS-calculated coordinates so it overlays the canvas and cannot be clipped by the toolbar's overflow context.
- Close-on-outside-click and Escape key handlers added.

**Files:** `client/whiteboard.html`, `client/css/toolbar.css`, `client/js/init.js`

---

## 10. Toolbar — Fully Responsive Single Row

**Problem:** The toolbar still had horizontal scroll and broke at narrow viewport widths.

**Changes (full responsive redesign):**

**Structure:**
- Toolbar locked to a single row (`height: 52px; flex-wrap: nowrap; overflow: hidden`) — never wraps, never scrolls.
- Divided into `#toolbar-tools` (left, `flex: 1`) and `#toolbar-auth` (right, `margin-left: auto`).

**Priority tiers:**
| Tier | Elements | Behaviour |
|------|----------|-----------|
| T1 — always | Pen, Eraser, Snap, More, avatar | Always visible in toolbar |
| T2 — medium | Undo, Redo, Size slider, Collaborate, Files, Save | Hidden below 700 px |
| T3 — menu only | Sketch name, Account, Storage, Clear | Always in More menu |

**More menu expanded:**
- **Group 0** (always): Prompt/Mode, Learning, Feedback, Guide.
- **Group 1** (< 700 px): Undo/Redo proxy buttons, Size slider proxy.
- **Group 2** (< 700 px): Collaborate, Files, Save proxy buttons.
- **Group 3** (always): Current sketch name with rename button (kept in sync with toolbar label via `setSketchNameDisplay` patch).
- **Group 4** (always): Signed-in-as / Sign in / Sign out.
- **Group 5** (always): Storage indicator, Clear canvas.

**Other details:**
- Compact sketch name label (max 120 px, truncated) replaces the old full-width display in the toolbar; clicking it opens the More menu.
- `openCollabFromMenu()` positions the Collaborate panel relative to the More button when the main Collaborate button is hidden.
- CSS custom properties: `--toolbar-height: 52px`, `--bp-medium: 900px`, `--bp-small: 700px`.
- Collab panel also converted to `position: fixed` for consistency.
- More panel clamps to right edge of viewport so it never overflows.

**Files:** `client/whiteboard.html`, `client/whiteboard.css`, `client/css/toolbar.css`, `client/js/init.js`
