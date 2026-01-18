# Golden Path Builder

Golden path + scenario editor with catalog-driven steps, Mermaid export, and Google Sheets export.

## Run

```bash
npm install
vercel dev
```

## Environment

Create a `.env.local` with:

```bash
GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3000/api/google/callback
GOOGLE_TOKEN_SECRET=...
NEXT_PUBLIC_GOOGLE_API_KEY=...
```

Notes:
- `GOOGLE_TOKEN_SECRET` should be a long random string.
- For production, set `GOOGLE_OAUTH_REDIRECT_URI` to your Vercel URL + `/api/google/callback`.
- `NEXT_PUBLIC_GOOGLE_API_KEY` is used for the Google Picker on the client.

## UX

- **Hierarchy layout (top-down)** via dagre.
- Drag from a node’s **bottom handle** to another node to create a dependency.
- Cycles are blocked.
- Click an edge and press **Delete** to remove (optimistic).
- “Add step” is a **canvas overlay button** (bottom-right).

## Persistence

- `GET /api/data` reads: `data/runtime_upgrade_seed.json`
- `POST /api/save` writes: `data/runtime_upgrade_seed.json`

> Note: Vercel deployments have a read-only filesystem. For hosted persistence, swap `/api/save` to a DB.

## Vercel Deployment

1. Push to GitHub.
2. Import the repo in Vercel.
3. Add the environment variables listed above in Vercel project settings.
4. Deploy.

## Google OAuth Setup

- Authorized redirect URI should match the deployed callback URL.
- Required scopes are handled in `app/api/google/auth/route.js`.
