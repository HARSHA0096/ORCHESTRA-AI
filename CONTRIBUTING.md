# Contributing

Thanks for helping with ORCHESTRA AI.

## Setup
- Node 22+, pnpm 10 (`npx --yes pnpm@10 ...` if pnpm is not installed).
- Frontend: `pnpm install --frozen-lockfile && pnpm dev`
- Backend: `cd backend && pnpm install --frozen-lockfile`, copy
  `backend/.env.example` to `backend/.env` (never commit `.env`), then
  `pnpm docker:up && pnpm db:generate && pnpm db:migrate && pnpm db:seed && pnpm dev`.

## Rules
- Never commit secrets, `.env` files, or API keys. Rotate anything exposed.
- Provider honesty: OpenAI + Demo are real; Claude/Gemini/DeepSeek/Groq/
  Ollama/Azure OpenAI/OpenRouter are stubs labelled not-connected. Do not
  present stubs as live in UI, API, README, or resume claims.
- This repo is Lovable-connected: do not force-push or rewrite `main` history.

## Checks before a PR
- Root: `pnpm lint && pnpm exec tsc --noEmit && pnpm run build`
- Backend: `pnpm lint && pnpm test` (plus `pnpm db:generate && pnpm typecheck && pnpm build` where Prisma is reachable)
