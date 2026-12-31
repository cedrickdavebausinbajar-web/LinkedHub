# LinkedHub

LinkedHub is a mobile-first social and messaging web application connected to Supabase.

## Live backend integrations

- Supabase email/password and email OTP authentication.
- Per-account profile records and profile media stored in Supabase Storage.
- Direct conversations and group conversations stored in Supabase.
- Server-backed text messages, reactions, read receipts, and chat media.
- Feed posts, comments, likes, reposts, media uploads, and Realtime refresh.
- Group membership and ownership controls enforced by database policies and RPCs.

## Run locally

Serve this directory over HTTPS or localhost. The app uses the Supabase project configured in `supabase-client.js`; never add a service-role key to browser code.

## Validation

Run:

```sh
node --check app.js
node --check supabase-client.js
node --test tests/smoke.test.cjs
```

GitHub Actions runs the smoke checks and builds a debug Android APK.

## Data integrity

The app does not seed sample conversations or pretend a local-only message was delivered. Outgoing text and media require a server-backed conversation. Voice messages remain unavailable until secure server-side audio upload and message persistence are implemented.

Some secondary features (including stories, channels, scheduled messages, calls, local device session history, and portions of group moderation) still need server-side persistence and cross-account verification. They must not be described as fully synchronized production features yet.

## Deployment

The GitHub Pages deployment workflow is ready, but the repository has not enabled Pages yet. A repository administrator must open Settings → Pages → Build and deployment, choose GitHub Actions as the source, and then rerun the LinkedHub web deployment workflow.
