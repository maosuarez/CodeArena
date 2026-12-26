# Contributing to Code Arena Platform

Thanks for your interest in contributing. This is a monorepo with an independent FastAPI backend and Next.js frontend, both deployed on Vercel.

## Project structure

- `backend/` — FastAPI + Python, MongoDB Atlas via Motor
- `frontend/` — Next.js 15 + TypeScript

See `CLAUDE.md` and `docs/context.md` for architecture and domain rules.

## Getting started

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```
Requires a `.env` with `MONGO_URL` and `MONGO_DB` (see `.env.example`; a local Docker Mongo instance is fine for dev).

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Requires `NEXT_PUBLIC_BASE_URL` pointing at the backend.

## Workflow

1. Fork the repo and create a branch off `main` (`feat/...`, `fix/...`, `docs/...`).
2. Make your changes. Keep commits focused — one logical change per commit.
3. Run relevant checks before opening a PR:
   - Frontend: `npm run lint` and `npm run build`
   - Backend: `pytest` (setup in `CLAUDE.md`), make sure the app boots (`uvicorn app.main:app --reload`) and exercise the affected endpoints
4. Open a pull request against `main` with a clear description of the change and why it's needed.

## Commit messages

Follow conventional commit style where practical: `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`. Describe the *why*, not just the *what*.

## Code style

- Backend: Pydantic v2 models in `models_entity/`, one route file per domain in `routes/`, business logic in `services/`.
- Frontend: use the existing `apiRequest<T>()` wrapper in `lib/api.ts` for all API calls; canonical types live in `lib/types.ts`.
- Match the surrounding code's conventions rather than introducing new patterns.

## Database changes

If you change `backend/app/database.py` indexes or `seed_admin`, note it in your PR — those changes need a manual production sync via the `backend-db-bootstrap.yml` GitHub Action and can't be applied by a maintainer without running it deliberately.

## Reporting bugs / requesting features

Open a GitHub issue with steps to reproduce (for bugs) or the motivating use case (for features). Check existing issues first to avoid duplicates.

## License

By contributing, you agree your contributions will be licensed under the project's [MIT License](LICENSE).
