# LinkedHub

A responsive, mobile-first messaging UI inspired by familiar chat applications, with original LinkedHub branding.

## Run locally

Open `index.html` in a modern browser. The front end uses the pinned Supabase JavaScript SDK for email/password authentication and email OTP verification; the remaining prototype content and preferences still use browser local storage.

For the installable/offline experience, serve the folder over HTTPS or localhost (service workers do not run from ordinary `file://` URLs).

## Features

- Responsive layout: compact navigation on smaller screens and a three-pane workspace on desktop
- Light and dark appearance, saved between visits
- Searchable chat list with All, Unread, and Groups filters
- Sample direct and group conversations
- Send messages locally, with timestamps and read-state styling
- React to any message with 👍 ❤️ 😂 😮; counts and your selected reactions toggle and persist in local storage
- Pin and unpin important messages, view a pinned-message banner, and open a dedicated pinned messages screen
- Forward messages from any chat or group into another conversation, preserving original sender and source-chat attribution
- Reply context previews include a keyboard-accessible jump link to the original message, with a temporary highlight and graceful handling when the original is unavailable
- Record voice messages using the browser microphone, with a live timer, animated waveform, cancel control, and inline playback; short recordings are stored locally in browser storage
- Attach photos and videos with inline previews, video playback, and a full-screen media viewer; binary files are kept in browser IndexedDB on this device
- Create text stories with selectable backgrounds, browse story rings, and view updates with timed progress bars; stories expire after 24 hours and stay local to this browser
- Create and browse broadcast channels, subscribe or unsubscribe, and publish text posts to locally stored channel feeds
- Add contacts and create group conversations
- Contacts directory with profile previews
- Calls history with clear-history control
- Editable local profile
- Settings for appearance, compact mode (applied to layout), notifications, sounds, and read receipts
- Defensive local-state migration so older or partially saved settings keep working
- Profile and section back-navigation fixes
- Export local app data as JSON and reset the demo state
- Web app manifest, SVG app icon, and service-worker shell cache

## Validation

A GitHub Actions workflow runs a JavaScript syntax check and Node.js smoke tests on pushes and pull requests targeting `main`. Run the same checks locally with `node --check app.js`, `node --check auth.js`, and `node --test tests/*.test.cjs`.

## Project files

- `index.html` — semantic app shell and page structure
- `styles.css` — responsive design system and components
- `app.js` — app state, rendering, and interactions
- `auth.js` / `auth.css` — Supabase email/password authentication, six-digit signup and recovery codes, and authentication UI
- `AUTH_SETUP.md` — required Supabase email-token template and SMTP setup
- `manifest.webmanifest` — install metadata
- `sw.js` — basic offline cache
- `icon.svg` — app icon

## Important scope notes

LinkedHub has Supabase email/password authentication with six-digit email verification and password-recovery codes. The Supabase email templates must be configured to use `{{ .Token }}` (not confirmation URLs), and production email delivery requires custom SMTP; see `AUTH_SETUP.md`. Messages, contacts, groups, feed content, settings, and call history remain prototype data stored locally in the browser unless their individual workflows are separately connected to the database. Messages are not yet delivered to other people. Real-time transport, push notifications, and actual voice/video calling are not yet implemented. Voice recording requires microphone permission and a browser with MediaRecorder support; recordings are saved as local data and are not uploaded. Photo and video attachments are stored locally in IndexedDB and are not uploaded. Attachments are limited to 40 MB per file. Clearing browser site data can remove locally stored media.

## Next engineering milestones

1. Connect all conversations, groups, feed content, and media to the authenticated database with per-user authorization and RLS.
2. Add a database schema for conversations, participants, messages, attachments, and read receipts.
3. Add real-time message delivery and server-side authorization.
4. Add secure file storage and upload validation.
5. Add WebRTC calling and push notifications.
6. Add automated accessibility, browser, and end-to-end tests.

- Create polls and quizzes in chats and groups with 2–6 options, single or multiple voting, answer results, quiz correctness feedback, and poll closing; votes are stored locally on this device

- Schedule text messages for a future date and time, review or cancel pending messages in the Scheduled screen, and automatically send due messages while the app remains open in the browser; schedules are local to this device
