# Project Report: AI-Powered Whiteboard Application

**Date:** February 2026
**Project Type:** Final Year Project (FYP)
**Technology Stack:** Vanilla HTML/CSS/JavaScript, Anthropic Claude API, Google Drive API

---

## 1. Overview

This project is a browser-based whiteboard application with an AI-assisted "Snap" feature that automatically converts rough, hand-drawn sketches into clean, professional vector graphics. It is built entirely as a client-side web application — no backend server is required — consisting of six files: `whiteboard.html`, `whiteboard.css`, `whiteboard.js`, `auth.js`, `storage.js`, and `config.js`.

The core value proposition is speed and polish: a user can sketch something freehand on a digital canvas, press a single button, and receive a professionally cleaned-up version of their drawing in seconds, powered by a large multimodal AI model.

---

## 2. Core Features

### 2.1 Freehand Drawing Canvas

The application presents a full-window HTML5 `<canvas>` element as its drawing surface. Users interact with it using either a mouse or touch input (supporting mobile and tablet devices). The canvas automatically resizes to fill the available browser window whenever the window dimensions change, preserving any existing drawing content during the resize.

Two drawing tools are available:

- **Pen** — draws black strokes with round line caps and joins, producing smooth continuous lines.
- **Eraser** — paints white over the canvas to remove strokes, effectively undoing sections of a drawing.

A brush size slider allows the stroke width to be adjusted from 1 to 60 pixels, giving the user control from fine detail lines to broad brush strokes. The current size value is displayed numerically beside the slider for precision.

### 2.2 AI "Snap" Feature

The signature feature of the application is the **Snap** button. When pressed, it:

1. Exports the entire canvas as a base64-encoded PNG image.
2. Sends that image, along with a detailed prompt, to the **Anthropic Messages API** using the `claude-opus-4-6` model — Anthropic's most capable model.
3. Instructs the model to act as a vector graphics designer: interpreting the hand-drawn sketch and reproducing it as clean, well-structured SVG markup with straight lines, perfect geometric shapes, legible text, and a polished overall composition.
4. Receives the raw SVG code from the model's response.
5. Validates and sanitises the SVG (stripping any unexpected markdown formatting, checking for XML parse errors).
6. Renders the SVG back onto the canvas, replacing the rough sketch with the cleaned-up version.

During the API call, a loading overlay is shown on top of the canvas — a spinning animation with the message "Cleaning up your sketch…" — and the Snap button is disabled to prevent duplicate requests. If the API call fails for any reason (network error, invalid SVG returned, API key error), an alert is shown to the user with the error message.

This feature makes the application particularly useful for creating diagrams, flowcharts, UI wireframes, or any other structured sketches where clean geometry matters.

### 2.3 Google Authentication

When the storage provider is enabled, the application displays an authentication area in the toolbar. Authentication is handled via **Google Identity Services (GIS)**, Google's modern OAuth 2.0 library for browser-based apps, loaded from Google's CDN.

When a user clicks "Sign in", the GIS token client opens Google's OAuth consent screen and requests two OAuth scopes:

- `drive.appdata` — permission to read and write files in the application's private folder on the user's Google Drive.
- `userinfo.profile` — permission to read the user's name and profile picture.

Once authorised, the application fetches the user's profile from the Google UserInfo endpoint and displays their name and avatar in the toolbar. A "Sign out" button revokes the access token and clears all local state, returning the app to an unauthenticated state and clearing the canvas.

The authentication module is encapsulated as a self-contained `Auth` object (using a module pattern / IIFE), exposing `init`, `signIn`, `signOut`, `token`, `user`, and `signedIn` methods to the rest of the application.

### 2.4 Cloud Storage via Google Drive

Sketches are persisted to the user's **Google Drive** using the Drive v3 REST API, specifically the `appDataFolder` — a hidden folder that is private to the application and invisible to the user in the standard Drive UI. This keeps the user's Drive uncluttered while still providing reliable cloud storage.

Each sketch is stored as a separate Drive file containing a JSON object with a version number and the canvas image encoded as a PNG data URL. Files are tagged with a custom `appProperties` key (`wbSketch: true`) so they can be efficiently queried without listing unrelated files.

The storage layer supports the following operations:

| Operation | Description |
|-----------|-------------|
| `list`    | Fetches all saved sketches, sorted newest-first, returning ID, name, and last-modified time. |
| `create`  | Uploads a new sketch using a multipart upload request with metadata and image payload. |
| `save`    | Overwrites the image data of an existing sketch using a media PATCH upload. |
| `load`    | Downloads a sketch file and extracts its image data URL. |
| `rename`  | Updates the Drive file's display name via a metadata PATCH request. |
| `remove`  | Permanently deletes a sketch file from Drive. |

The storage logic is implemented in a `DriveStorage` object and exposed through a `Storage` facade that checks the configured `STORAGE_PROVIDER` constant before dispatching. This design makes it straightforward to add alternative storage backends in the future (e.g., local storage, another cloud service).

### 2.5 Sketch File Management

When signed in, users have access to a file management panel accessible via the "Files" button in the toolbar. The panel is a modal overlay showing a scrollable list of all saved sketches with their names and relative timestamps ("just now", "5m ago", "3h ago", "2d ago").

From the files panel, users can:

- **Open** a sketch by clicking its name, which saves the current sketch first (if it has a Drive ID) before loading the selected one.
- **Create** a new blank sketch with the "+ New" button.
- **Delete** a sketch with the trash icon, after a confirmation prompt.

The current open sketch's name is displayed in the toolbar and can be clicked to rename it inline (via a browser prompt). The application auto-saves the current sketch two seconds after the last drawing action, but only if the sketch already has a Drive file ID. New sketches require an explicit "Save" button press so the user can assign a name. Save status feedback ("unsaved", "saving…", "saved", "save failed") is shown in small text beside the Save button.

---

## 3. Configuration

All deployment-specific values are centralised in `config.js`:

- **`ANTHROPIC_API_KEY`** — the API key used to authenticate calls to the Anthropic Claude API.
- **`STORAGE_PROVIDER`** — controls whether cloud storage is active. Set to `'google-drive'` to enable Drive integration, or `'none'` to run the app in a purely local, session-only mode with no login UI shown.
- **`GOOGLE_CLIENT_ID`** — the OAuth 2.0 client ID from Google Cloud Console, required for Drive integration.

---

## 4. Architecture

The application follows a straightforward, file-per-concern architecture with no build toolchain, bundler, or framework:

```
whiteboard.html   — Application shell, toolbar markup, canvas element, modal HTML
whiteboard.css    — All visual styling: toolbar, buttons, canvas, modal, overlays
config.js         — API keys and provider configuration
auth.js           — Google OAuth module (Auth object)
storage.js        — Drive API module (DriveStorage + Storage facade)
whiteboard.js     — Drawing logic, Snap feature, save/load orchestration, UI wiring
```

Scripts are loaded in dependency order at the bottom of the HTML body: `config.js` first (so constants are available globally), then `auth.js`, then `storage.js`, then `whiteboard.js`. The latter three all rely on values defined by their predecessors.

The entire codebase is client-side JavaScript with no server component. API calls to both Anthropic and Google are made directly from the browser. The Anthropic API call includes the `anthropic-dangerous-direct-browser-access: true` header, which is required when calling the Anthropic API from a browser environment (as opposed to a server).

---

## 5. User Workflow

A typical session with storage enabled proceeds as follows:

1. The user opens the HTML file in a browser.
2. They click "Sign in" and complete Google's OAuth consent flow.
3. The application automatically loads the most recently modified sketch from Drive.
4. The user draws on the canvas using the pen tool, adjusting brush size as needed.
5. When satisfied, they press "Snap" to have Claude redraw the sketch as clean SVG.
6. They click "Save" (or wait for auto-save) to persist the result to Drive.
7. They can open the Files panel to switch between sketches, create new ones, or delete old ones.
8. Clicking "Sign out" revokes the session and clears the canvas.

Without storage configured (`STORAGE_PROVIDER = 'none'`), the login UI is hidden entirely and the application functions as a simple local drawing tool with the Snap feature available — drawings are not persisted between sessions.

---

## 6. Summary

This project demonstrates a practical integration of a large multimodal AI model (Claude claude-opus-4-6) into a real-world productivity tool. By combining a lightweight browser-based drawing canvas with AI-powered vector conversion and cloud-based persistence via Google Drive, it delivers a focused, useful application: the ability to rapidly produce clean diagrams and graphics from rough freehand sketches, with sketches saved and accessible from any device. The architecture is intentionally simple — no server, no framework, no build step — making it easy to understand, deploy, and extend.
