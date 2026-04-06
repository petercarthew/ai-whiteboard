# AI-Powered Whiteboard

A browser-based collaborative whiteboard with an AI **Snap** feature that converts rough hand-drawn sketches into clean SVG vector graphics — powered by the Anthropic Claude API.

Built as a Final Year Project (FYP) using vanilla HTML/CSS/JavaScript on the client and Node.js/Express on the server. No frontend framework or build toolchain is required.

---

## Features

- **Freehand drawing** — pen and eraser tools with adjustable brush size, undo/redo (50 steps)
- **AI Snap** — sends your sketch to Claude, which returns a clean SVG redraw
- **Conversation memory** — follow up with corrections; the model remembers the last 6 exchanges
- **Presets** — domain-specific prompts for Mathematics, Chemistry, Physics, Biology, Computer Science, and General use
- **Style learning** — logs your correction instructions to Firestore and personalises future Snaps
- **Firebase Auth** — email/password sign-up/in and Google OAuth
- **Firestore storage** — sketches are saved to your Firestore database, accessible from any device
- **Real-time collaboration** — share a room code; participants can view or draw together; owner controls write access
- **User preferences** — preset, learning strategy, and API settings persist across devices via Firestore
- **Responsive toolbar** — single-row toolbar that never scrolls; secondary controls collapse into a "More" menu at narrow widths
- **Auto-save** — saves 2 seconds after your last stroke when signed in

---

## Getting Started

### Prerequisites

- Node.js 18 or later
- A modern browser (Chrome, Firefox, Edge, Safari)
- An [Anthropic API key](https://console.anthropic.com/)
- A Firebase project with **Firestore** and **Authentication** enabled

### Setup

1. **Clone the repository**

   ```bash
   git clone https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
   cd YOUR_REPO_NAME
   ```

2. **Install server dependencies**

   ```bash
   npm install
   ```

3. **Create your client config**

   ```bash
   cp client/config.example.js client/config.js
   ```

   Open `client/config.js` and fill in:

   | Variable | Where to get it |
   |---|---|
   | `firebaseConfig` values | Firebase Console → Project Settings → Your apps |

4. **Create your server environment file**

   ```bash
   cp .env.example .env
   ```

   Open `.env` and fill in:

   | Variable | Description |
   |---|---|
   | `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com/) → API Keys |
   | `FIREBASE_PROJECT_ID` | Firebase Console → Project Settings |
   | `FIREBASE_CLIENT_EMAIL` | Firebase Console → Service Accounts → Generate new private key |
   | `FIREBASE_PRIVATE_KEY` | Same JSON file as above |

5. **Start the server**

   ```bash
   npm start
   ```

   Or for development with auto-reload:

   ```bash
   npm run dev
   ```

6. **Open the app**

   Navigate to `http://localhost:3000` in your browser.

### Firestore Security Rules

Copy the contents of `firestore.rules` and publish them in the Firebase Console under **Firestore → Rules**. Without this step, the "Files" panel will return a permissions error.

---

## Project Structure

```
├── server/
│   ├── index.js              # Express + Socket.io server, collaboration rooms
│   ├── routes/
│   │   └── snap.js           # POST /api/snap — proxies canvas to Claude API
│   └── middleware/
│       └── auth.js           # Firebase Admin token verification
│
├── client/
│   ├── whiteboard.html       # Application shell, toolbar, canvas, modals
│   ├── whiteboard.css        # Global styles and responsive toolbar rules
│   ├── css/
│   │   ├── toolbar.css       # Toolbar layout
│   │   ├── auth.css          # Auth modal and auth-area styles
│   │   ├── canvas.css        # Canvas and loading overlay
│   │   ├── modals.css        # Prompt/files modals
│   │   ├── feedback-bar.css  # Thumbs-up/down feedback bar
│   │   ├── instruction-bar.css
│   │   └── onboarding.css
│   ├── js/
│   │   ├── canvas.js         # Drawing, undo/redo, remote stroke rendering
│   │   ├── auth-ui.js        # Save/load, file management, auth UI updates
│   │   └── init.js           # App wiring, preferences, toolbar helpers
│   ├── firebase.js           # Firebase SDK init, style learning helpers
│   ├── auth.js               # Thin Firebase Auth wrapper
│   ├── auth-modal.js         # Auth modal open/close, sign-in/sign-up logic
│   ├── sketch-storage.js     # Firestore-backed sketch persistence
│   ├── storage.js            # Style guidelines / shared storage helpers
│   ├── collaboration.js      # Socket.io client, room create/join, permissions
│   ├── llm.js                # Claude API call via /api/snap
│   ├── config.js             # Firebase config (gitignored)
│   └── config.example.js     # Template — copy to config.js
│
├── firestore.rules           # Firestore security rules (publish via Console)
├── .env.example              # Server environment variable template
├── package.json
└── README.md
```

---

## Architecture

```
Browser (client/)
  ├── Firebase Auth   → sign in / sign out / anonymous fallback
  ├── Firestore       → sketch storage, user preferences, style learning
  └── Socket.io       → real-time collaboration strokes and room events
          │
          ▼
  Node.js Server (server/)
  ├── Express         → serves static client files
  ├── POST /api/snap  → verifies Firebase token, proxies canvas to Claude API
  └── Socket.io       → manages collaboration rooms and role-based permissions
          │
          ▼
  Anthropic Claude API  →  returns clean SVG from sketch image
```

API calls to Anthropic are made **server-side only**; the API key never reaches the browser.

---

## Collaboration

1. Sign in with an account.
2. Click **Collaborate** in the toolbar.
3. Click **Start session** — a room code (e.g. `WB-1234`) is generated.
4. Share the code with others; they enter it and click **Join**.
5. All participants can see strokes in real time.
6. The session owner can click **Allow drawing** to grant write access to viewers, and click again to revoke it.
7. Click **Leave** to exit the session.

---

## Responsive Toolbar

The toolbar is always a single row regardless of viewport width:

| Viewport | Visible in toolbar | Collapsed into More menu |
|---|---|---|
| ≥ 700 px | Pen, Eraser, Undo, Redo, Size, Snap, More, Collaborate, Files, Save, avatar | Prompt, Learning, Feedback, Sketch, Account, Storage, Clear |
| < 700 px | Pen, Eraser, Snap, More, avatar | All of the above + Undo, Redo, Size, Collaborate, Files, Save |

---

## Security Notes

- `client/config.js` and `.env` are excluded from version control — never commit them.
- The Anthropic API key is held server-side and is never sent to the browser.
- Firebase ID tokens are verified server-side on every `/api/snap` request.
- Firestore security rules enforce per-user data isolation; publish `firestore.rules` before going to production.

---

## License

MIT
