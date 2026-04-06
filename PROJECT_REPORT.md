# Project Report: AI-Powered Whiteboard Application

**Date:** April 2026
**Project Type:** Final Year Project (FYP)
**Technology Stack:** Vanilla HTML/CSS/JavaScript, Node.js/Express, Socket.io, Firebase (Auth + Firestore), Anthropic Claude API

---

## 1. Overview

This project is a browser-based collaborative whiteboard application with an AI-assisted "Snap" feature that automatically converts rough, hand-drawn sketches into clean, professional vector graphics. The application has evolved from a purely client-side prototype into a full-stack system with a Node.js server handling API proxying, real-time collaboration via WebSockets, and server-side authentication.

The core value proposition remains unchanged: a user sketches something freehand on a digital canvas, presses a single button, and receives a professionally cleaned-up SVG version of their drawing in seconds, powered by Anthropic's Claude multimodal model. The application now additionally supports cloud persistence of sketches, multi-user collaboration sessions, and account-based preferences.

---

## 2. System Architecture

```
Browser (client)
  ├── Firebase Auth   → email/password + Google OAuth, anonymous fallback
  ├── Firestore       → sketch storage, user preferences, style learning
  └── Socket.io       → real-time collaboration strokes and room events
          │
          ▼
  Node.js Server
  ├── Express         → serves static client files, hosts /api/snap
  ├── POST /api/snap  → verifies Firebase ID token; proxies canvas PNG
  │                     to Anthropic Claude API; returns SVG
  └── Socket.io       → manages in-memory collaboration rooms,
                        role-based write permissions
          │
          ▼
  Anthropic Claude API  →  returns clean SVG from sketch image
```

The client files (HTML, CSS, JS) are served statically by the Express server. All API keys are held server-side; no secret credentials reach the browser.

---

## 3. Core Features

### 3.1 Freehand Drawing Canvas

A full-window HTML5 `<canvas>` element serves as the drawing surface, supporting mouse and touch input. The canvas automatically resizes to fill the available space, preserving drawing content. Two tools are available: **Pen** (black strokes with round caps and joins) and **Eraser** (paints white to remove strokes). A brush-size slider ranges from 1 to 20 pixels. An undo/redo stack (50 steps, Ctrl+Z / Ctrl+Shift+Z) is maintained in memory.

### 3.2 AI "Snap" Feature

The signature feature of the application. When the user presses **Snap**:

1. The canvas is exported as a base64 PNG.
2. The PNG plus a system prompt (configurable via preset) are sent as a POST request to `/api/snap` on the Node.js server, with a Firebase ID token in the `Authorization: Bearer` header.
3. The server verifies the token, then forwards the request to the Anthropic Messages API using `claude-opus-4-6`.
4. Claude interprets the sketch and returns clean, well-structured SVG markup.
5. The SVG is validated, sanitised, and rendered back onto the canvas.

A loading overlay is shown during the API call. The model retains a conversation history of six exchanges, so users can follow up with corrections ("make the arrows thicker", "add a label here") without re-explaining the drawing.

### 3.3 Domain Presets and Style Learning

Six built-in presets configure the system prompt for different domains: Mathematics, Chemistry, Physics, Biology, Computer Science, and General. Users can also write a fully custom prompt.

The **style learning** system logs correction instructions to a `styleInstructions` Firestore collection. Before each Snap, the system queries these stored instructions and injects them into the prompt, so the model learns a user's stylistic preferences over time. Users can opt in to contributing their instructions to a shared pool so others benefit from accumulated feedback.

### 3.4 Firebase Authentication

Authentication is handled by the Firebase Auth SDK, replacing an earlier Google Identity Services (GIS) implementation. Two sign-in methods are supported:

- **Email / password** — account creation with a password strength indicator, and a "forgot password" flow that sends a Firebase reset email.
- **Google OAuth** — via `firebase.auth().signInWithPopup(googleProvider)`.

Anonymous sign-in is used as a silent fallback when no account exists, so the style-learning feature (which only requires Firestore writes, not user identity) continues to function for unauthenticated visitors.

The `onAuthStateChanged` listener drives all UI updates. When a real (non-anonymous) user signs in, the application loads their sketch list and preferences from Firestore. Firebase ID tokens are attached as `Authorization: Bearer` headers on all `/api/snap` requests and verified server-side by Firebase Admin SDK.

### 3.5 Firestore Sketch Storage

Sketches are stored as documents in a `sketches` Firestore collection, replacing an earlier Google Drive implementation. Each document contains: `ownerId`, `ownerName`, `name`, `canvasDataUrl` (PNG as a data URL), `createdAt`, `updatedAt`, `collaborators` (array of UIDs with access), and `collaboratorRoles` (map of UID → role).

The `SketchStorage` module exposes `list`, `create`, `save`, `load`, `rename`, and `remove`. The `list` operation runs two parallel Firestore queries (owned documents + documents where the current UID appears in `collaborators`) and merges the results client-side, sorted by `updatedAt` descending. This avoids the need for a composite Firestore index.

Auto-save triggers 2 seconds after the last drawing stroke when signed in with an existing sketch ID. New sketches prompt the user for a name on first explicit save.

### 3.6 User Preferences Persistence

When a signed-in user changes a preference (active preset, learning strategy, LLM config, contribute-to-shared toggle), that preference is debounce-saved to `users/{uid}.preferences` in Firestore. On next sign-in from any device, the preferences are loaded and applied before the UI is shown.

### 3.7 Real-Time Collaboration

Collaboration is built on Socket.io with an in-memory room map on the server. Each room tracks participant UIDs, display names, socket IDs, and roles (`owner` / `write` / `read`).

**Session lifecycle:**

1. Owner clicks **Start session**. The client emits an `authenticate` event containing a Firebase ID token. The server verifies the token, creates a room with a random 7-character code (e.g. `WB-A3F9`), and assigns the user the `owner` role.
2. A viewer enters the code and clicks **Join**. The server verifies their token, adds them to the room as a `read` participant, and broadcasts an updated participant list.
3. All drawing strokes are broadcast as `stroke` events to all room members in real time.
4. The owner can toggle write access for all viewers via **Allow drawing** / **Revoke drawing**. The server updates all `read` roles to `write` (or back) and emits `write-granted` / `write-revoked` to affected sockets.
5. The active room code is persisted to Firestore preferences so it can be restored on page refresh.

Strokes received from remote participants are rendered directly onto the canvas. The first remote stroke clears any placeholder text that may be visible on a fresh canvas.

### 3.8 Firestore Security Rules

Firestore security rules enforce data isolation:

- `users/{uid}` — readable and writable only by the matching authenticated user.
- `sketches/{id}` — owner has full control; users listed in `collaborators` can read and update canvas data.
- `rooms/{code}` — any authenticated user can create a room; participants (listed in the document) can read and update it.
- Style learning collections (`styleInstructions`, `snapFeedback`, `styleGuidelines`) — authenticated users can read shared guidelines and write their own feedback.

---

## 4. Responsive Toolbar Design

The toolbar was redesigned to work cleanly at all viewport widths from 320 px upward, using a priority-based collapse strategy.

**Structural approach:**
- The toolbar is locked to a single row (`height: 52px; flex-wrap: nowrap; overflow: hidden`). It never wraps or scrolls horizontally.
- Contents are split into `#toolbar-tools` (left, `flex: 1`) and `#toolbar-auth` (right, `margin-left: auto`).
- Dropdown panels (`#more-panel`, `#collab-panel`) use `position: fixed` with JavaScript-calculated coordinates so they overlay the canvas and cannot be clipped by the toolbar's `overflow: hidden` context.

**Priority tiers:**

| Tier | Elements | Rule |
|------|----------|------|
| T1 — always visible | Pen, Eraser, Snap, More, avatar | Always in toolbar |
| T2 — medium width | Undo, Redo, Size slider, Collaborate, Files, Save | Hidden below 700 px via `.tb-t2 { display: none !important }` |
| T3 — menu only | Sketch name, Account, Storage, Clear | Always in More menu |

**More menu:**
The "More" button opens a dropdown containing all T3 items at all times, plus T2 proxy controls (Undo/Redo buttons, Size slider, Collaborate, Files, Save) that become visible below 700 px via `.more-t2-section { display: block }`. This ensures every feature remains accessible at any screen width.

**CSS implementation:**
- Custom properties: `--toolbar-height: 52px`, `--bp-medium: 900px`, `--bp-small: 700px`.
- Responsive rules live in `whiteboard.css`; base layout rules live in `css/toolbar.css`.
- No JavaScript is used to manage breakpoint behaviour.

---

## 5. File Structure

```
├── server/
│   ├── index.js              # Express + Socket.io server
│   ├── routes/snap.js        # /api/snap endpoint
│   └── middleware/auth.js    # Firebase Admin token verification
│
├── client/
│   ├── whiteboard.html       # Application shell and toolbar markup
│   ├── whiteboard.css        # Global styles, responsive toolbar
│   ├── css/                  # Modular CSS (toolbar, auth, canvas, modals…)
│   ├── js/
│   │   ├── canvas.js         # Drawing logic and remote stroke rendering
│   │   ├── auth-ui.js        # Save/load, file management, auth UI
│   │   └── init.js           # App wiring, preferences, toolbar helpers
│   ├── firebase.js           # Firebase SDK init and style-learning helpers
│   ├── auth.js               # Firebase Auth wrapper
│   ├── auth-modal.js         # Auth modal logic
│   ├── sketch-storage.js     # Firestore sketch CRUD
│   ├── storage.js            # Style guidelines helpers
│   ├── collaboration.js      # Socket.io client and room management
│   └── llm.js                # /api/snap client call
│
├── firestore.rules           # Firestore security rules
├── .env.example              # Server environment template
├── package.json
└── CHANGES.md                # Detailed session change log
```

---

## 6. Configuration

**Client** (`client/config.js`, gitignored):
```js
const firebaseConfig = { apiKey, authDomain, projectId, … };
```

**Server** (`.env`, gitignored):
```
ANTHROPIC_API_KEY=sk-ant-...
FIREBASE_PROJECT_ID=...
FIREBASE_CLIENT_EMAIL=...
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n..."
PORT=3000
```

---

## 7. Security

- The Anthropic API key is held server-side only — never sent to the browser.
- Every `/api/snap` request requires a valid Firebase ID token, verified by Firebase Admin SDK.
- `client/config.js` and `.env` are excluded from version control via `.gitignore`.
- Firestore security rules enforce per-user data isolation; they must be published via the Firebase Console before production use.

---

## 8. User Workflow

1. Open the application in a browser (`http://localhost:3000`).
2. Click **Sign in** in the toolbar and authenticate (email/password or Google).
3. The most recent sketch is loaded automatically from Firestore.
4. Draw on the canvas with the Pen tool, adjust brush size as needed.
5. Press **Snap** to have Claude redraw the sketch as clean SVG.
6. The sketch auto-saves after 2 seconds of inactivity, or click **Save** explicitly.
7. Use the **More** menu for prompt settings, learning options, feedback, and account management.
8. Click **Collaborate** to start a session and share the room code with others.
9. Sign out via More → Sign out.

---

## 9. Summary

This project demonstrates a practical integration of a large multimodal AI model into a real-world collaborative productivity tool. The application has evolved through several major architectural phases:

- **v1** — Single-file client-side app with direct browser-to-API calls.
- **v2** — Modular client with Google Drive storage and Google Auth.
- **v3** — Full-stack application: Node.js server, Firebase Auth, Firestore storage, Socket.io collaboration, and a fully responsive toolbar that adapts cleanly from 320 px to desktop widths.

The result is a focused, usable tool: sketch anything freehand, press Snap, and receive a clean diagram — with your work saved to the cloud, shareable in real time, and accessible from any device.
