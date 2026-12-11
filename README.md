# Anon Watcher

Anon Watcher uses one input to search YouTube videos and playlists, play a YouTube URL or 11-character video ID, or play a direct MP4/HLS (`.m3u8`) URL. Playback appears above search results. Open a playlist and choose **Autoplay entire playlist** to play its videos in order; use **Loop playlist** in the player bar to restart the playlist after its last video.

When signed out, watch history, saved videos, recent searches, and an optional YouTube Data API fallback key stay in browser `localStorage`. Signing in syncs saved items, watch history, and recent searches to the server account database. Passwords are stored as scrypt hashes; sign-in uses a persistent, HTTP-only, SameSite cookie that is extended for 30 days when the site is opened. The browser never stores the account password or session token in `localStorage`. The fallback key remains browser-only and is sent directly to YouTube when server search is unavailable or over quota. YouTube playback uses the `youtube-nocookie.com` embed. Direct media is played by the browser; HLS support depends on the browser.

Each playing YouTube video has a comments panel with separate YouTube and Anon Watcher views. YouTube comments require the server-side `YOUTUBE_API_KEY`; Anon Watcher comments are stored with the account database and can be posted by signed-in, active accounts. Before storage, comments are checked for clear threats, harassment, incitement, exploitation-related content, links, contact information, and repetitive spam. The checks are pattern-based, so they can miss context or incorrectly flag content. Existing account sessions are restored when the page loads.

Recent search terms are stored in browser `localStorage` (up to eight) and sync when signed in. Select a recent term to search again, or use **Clear** beside the recent searches to remove them. **Clear local data** in the Library removes this device's data; account-synced data remains on the server.

The interface includes YouTube-style channel cards and Subscribe controls. Subscriptions sync to signed-in accounts and browser notifications can alert you to new uploads; notification permission must be granted in the browser, and checks run every 15 minutes while the app is open.

YouTube search normally requires a server-side key. Set `YOUTUBE_API_KEY` before starting the Anon Watcher server, or add an optional fallback key in **Settings**. `GET /health` provides a lightweight server health check.

## Accounts

Accounts are available when the app is served by its Node.js server; the GitHub Pages static deployment does not provide account APIs. User accounts and synced libraries are stored in SQLite at `data/anon-watcher.sqlite` by default. Set `ANON_WATCHER_DB` to use another database file, and ensure the location is persistent and backed up in production.

Registration requires an email address, a password of 12–128 characters, and acceptance of the current [Terms of Service](public/terms.html) and [Community Policies](public/community-policies.html). Acceptance versions and timestamps are recorded with the account. Password recovery requires an SMTP service. Configure these environment variables before starting the server:

- `SMTP_URL`: Nodemailer SMTP connection URL (keep credentials in the deployment environment; STARTTLS is required for SMTP connections).
- `MAIL_FROM`: sender address used for reset messages.
- `APP_BASE_URL`: public app URL used to build reset links (for example, `https://watch.example.com/`).

In production, set `NODE_ENV=production` to enable secure session cookies; serve the app over HTTPS. Password reset links expire after one hour. If SMTP is not configured, reset requests return an explicit configuration error.