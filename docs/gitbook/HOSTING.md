# Hosting this book on docs.mozpaga.xyz

## Live now (Vercel)

The markdown in this folder is served by the main Next.js app:

- `https://docs.mozpaga.xyz` (custom domain)
- `https://www.mozpaga.xyz/docs` (same pages on the app host)

Middleware rewrites the docs host root into `/docs/*`.

## Optional later (GitBook)

1. Create a GitBook space and enable **Git Sync** with this repo.
2. Set the sync root to `docs/gitbook` (see repo `.gitbook.yaml`).
3. Point DNS **docs.mozpaga.xyz** at GitBook’s CNAME instead of (or in addition to) the Vercel docs host if you switch.

