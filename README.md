# AI-Powered Whiteboard

A browser-based whiteboard application with an AI "Snap" feature that converts rough hand-drawn sketches into clean, professional SVG vector graphics — powered by the Anthropic Claude API.

Built as a Final Year Project (FYP) using vanilla HTML/CSS/JavaScript with no build toolchain or framework.

---

## Features

- **Freehand drawing** — pen and eraser tools with adjustable brush size
- **AI Snap** — sends your sketch to Claude, which returns a clean SVG redraw
- **Conversation memory** — follow up with corrections; the model remembers the last 6 exchanges
- **Presets** — domain-specific prompts for Mathematics, Chemistry, Physics, Biology, Computer Science, and General use
- **Style learning** — the app can log your correction instructions to Firebase and use them to personalise future Snaps
- **Google Drive storage** — sketches are saved to your Drive's private `appDataFolder`
- **Undo/redo** — 50-item history (Ctrl+Z / Ctrl+Shift+Z)
- **Auto-save** — saves 2 seconds after your last stroke
- **Offline-first** — works without login when `STORAGE_PROVIDER` is set to `'none'`

---

## Getting Started

### Prerequisites

- A modern browser (Chrome, Firefox, Edge, Safari)
- An [Anthropic API key](https://console.anthropic.com/)
- *(Optional)* A Google Cloud project with the Drive API enabled and an OAuth 2.0 Web Client ID
- *(Optional)* A Firebase project with Firestore enabled

### Setup

1. **Clone the repository**

   ```bash
   git clone https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
   cd YOUR_REPO_NAME
   ```

2. **Create your config file**

   ```bash
   cp config.example.js config.js
   ```

3. **Fill in your credentials** — open `config.js` and replace each placeholder:

   | Variable | Where to get it |
   |---|---|
   | `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com/) → API Keys |
   | `firebaseConfig` values | [console.firebase.google.com](https://console.firebase.google.com/) → Project Settings → Your apps |
   | `GOOGLE_CLIENT_ID` | [console.cloud.google.com](https://console.cloud.google.com/) → APIs & Services → Credentials |

   To run without cloud storage, set `STORAGE_PROVIDER = 'none'` and leave the Firebase and Google fields as-is.

4. **Open the app**

   Open `whiteboard.html` directly in your browser — no server required.

   > **Note:** Google OAuth requires the page to be served from an authorised origin. For local development, add `http://localhost` (or your local server URL) to the *Authorised JavaScript origins* list in your Google Cloud OAuth client settings.

---

## Project Structure

```
├── whiteboard.html      # Application shell, toolbar, canvas, modals
├── whiteboard.css       # All styling
├── whiteboard.js        # Drawing logic, Snap feature, UI wiring
├── auth.js              # Google OAuth module
├── storage.js           # Google Drive storage module
├── firebase.js          # Firebase / style learning module
├── config.example.js    # Template — copy to config.js and fill in your keys
└── config.js            # Your local config with real keys (gitignored)
```

---

## Configuration

All deployment-specific values live in `config.js` (gitignored):

```js
const ANTHROPIC_API_KEY = 'sk-ant-...';   // Anthropic API key

const firebaseConfig = { ... };           // Firebase project config
                                          // (leave empty strings to disable learning)

const STORAGE_PROVIDER = 'google-drive'; // 'google-drive' | 'none'
const GOOGLE_CLIENT_ID = '...';           // OAuth 2.0 Web Client ID
```

At runtime, the API endpoint and model can also be changed via the settings modal (Prompt → API Settings) without editing `config.js`. Settings are stored in `localStorage`.

---

## Architecture

The app is entirely client-side — no backend server, no build step, no dependencies to install.

```
whiteboard.html  →  loads scripts in order:
  config.js      →  global constants
  auth.js        →  Auth object (Google OAuth)
  storage.js     →  DriveStorage + Storage facade
  firebase.js    →  Firebase / style learning
  whiteboard.js  →  main application logic
```

API calls to Anthropic and Google are made directly from the browser. The Anthropic call includes the `anthropic-dangerous-direct-browser-access: true` header, which is required for browser-side usage.

---

## Security Note

`config.js` is excluded from version control via `.gitignore` to keep API keys out of the repository. Never commit your real `config.js`. The `config.example.js` file contains only placeholder values and is safe to commit.

Because this is a pure client-side app, your Anthropic API key will be visible in the browser's source to anyone you share the running page with. For a production deployment, consider routing Snap requests through a backend proxy that holds the key server-side.

---

## License

MIT
