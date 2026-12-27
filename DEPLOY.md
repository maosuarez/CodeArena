# Deployment Guide — Code Arena

Complete instructions for deploying Code Arena for local development, Docker production, and cloud services (Vercel and MongoDB Atlas).

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Local Deployment with Docker Compose](#local-deployment-with-docker-compose)
3. [Manual Deployment without Docker](#manual-deployment-without-docker)
4. [Environment Variables Configuration](#environment-variables-configuration)
5. [External Services](#external-services)
6. [Post-Deployment Verification](#post-deployment-verification)
7. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### For Local Development (Docker Compose)

- **Docker**: v20.10 or higher
- **Docker Compose**: v1.29 or higher
- **Git**: to clone the repository

Verify:
```bash
docker --version
docker compose version
```

### For Manual Deployment without Docker

- **Python**: v3.11 or higher
- **Node.js**: v18 or higher (includes npm)
- **MongoDB**: Docker container or external instance
- **Git**: to clone the repository

Verify:
```bash
python --version
node --version
npm --version
```

### For Production (Vercel + MongoDB Atlas)

- **Git**: for version control and Vercel integration
- **MongoDB Atlas Account**: for free M0 tier database
- **Vercel Account**: to deploy backend and frontend

---

## Local Deployment with Docker Compose

**Estimated time**: 5-10 minutes (first time, includes image downloads).

### Steps

1. **Clone the Repository**

   ```bash
   git clone https://github.com/your-username/code-arena.git
   cd code-arena
   ```

2. **Copy Environment Variables File**

   ```bash
   cp .env.example .env
   ```

3. **Adjust Environment Variables (Optional)**

   Open `.env` and verify default values are appropriate for development:
   - `MONGO_URL=mongodb://mongo:27017` — Internal container, correct for development.
   - `MONGO_DB=code_arena` — Database name, can change.
   - `SECRET_KEY=change-this-in-production` — Change in production.
   - `NEXT_PUBLIC_BASE_URL=/backend` — Proxy mode, correct for local development.
   - `BACKEND_INTERNAL_URL=http://backend:8000` — Docker internal network, correct.

4. **Build and Start Services**

   ```bash
   docker compose up --build
   ```

   Wait for messages like:
   ```
   backend  | Uvicorn running on http://0.0.0.0:8000
   frontend | Local:        http://localhost:3000
   ```

5. **Access the Application**

   - **Frontend**: http://localhost:3000
   - **Backend API**: http://localhost:8000
   - **API Docs**: http://localhost:8000/docs

6. **Stop Services**

   ```bash
   docker compose down
   ```

   To clean up data volumes:
   ```bash
   docker compose down -v
   ```

### Proxy Mode vs. Direct Mode

By default, docker-compose uses **proxy mode**:
- The backend is NOT exposed to the host.
- Frontend at `localhost:3000` rewrites `/backend/*` to `http://backend:8000/*` (Docker internal network).
- Browser never calls backend directly.

To activate **direct mode** (if you need to expose backend to host):
1. Uncomment the line `ports: ["8000:8000"]` in `docker-compose.yml` under `backend` service.
2. In `.env`, change:
   ```
   NEXT_PUBLIC_BASE_URL=http://localhost:8000  # or your public backend URL
   BACKEND_INTERNAL_URL=                        # Leave empty to disable proxy
   ```
3. Rebuild: `docker compose up --build`

---

## Manual Deployment without Docker

**For local development without containers.**

### Backend

1. **Start MongoDB** (with Docker, or local instance)

   ```bash
   docker run -d \
     -p 27017:27017 \
     -v mongo-data:/data/db \
     --name code-arena-mongo \
     mongo:7
   ```

   Or if you have MongoDB installed locally, start the service:
   ```bash
   # Linux/macOS
   mongod --dbpath /path/to/data

   # Windows
   mongod --dbpath C:\data\db
   ```

2. **Create a `.env` File at Root or in `backend/`**

   ```bash
   cd backend
   # Copy and edit
   cp ../.env.example .env
   ```

   Adjust:
   ```
   MONGO_URL=mongodb://localhost:27017
   MONGO_DB=code_arena
   SECRET_KEY=your-secure-secret-key
   JUDGE0_API_URL=https://judge0.maosuarez.com
   JUDGE0_API_KEY=
   ```

3. **Install Python Dependencies**

   ```bash
   cd backend
   python -m venv venv

   # Activate the virtualenv
   # Linux/macOS:
   source venv/bin/activate
   # Windows:
   venv\Scripts\activate

   pip install -r requirements.txt
   ```

4. **Start Backend Server**

   ```bash
   uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
   ```

   You should see:
   ```
   Uvicorn running on http://0.0.0.0:8000
   ```

5. **Verify the API**

   Open http://localhost:8000/docs in your browser.

### Frontend

In another terminal:

1. **Navigate to Frontend**

   ```bash
   cd frontend
   ```

2. **Install Node Dependencies**

   ```bash
   npm install
   ```

3. **Create `.env.local` File**

   ```bash
   # In frontend/
   echo "NEXT_PUBLIC_BASE_URL=http://localhost:8000" > .env.local
   echo "NEXT_PUBLIC_MQTT_WS_URL=wss://mqtt.yourdomain.com/mqtt" >> .env.local
   echo "NEXT_PUBLIC_MQTT_TOPIC_PREFIX=code-arena" >> .env.local
   ```

4. **Start Frontend Server**

   ```bash
   npm run dev
   ```

   You should see:
   ```
   ▲ Next.js 15.5.2
   - Local: http://localhost:3000
   ```

5. **Access the Application**

   http://localhost:3000

---

## Environment Variables Configuration

### Backend (root `.env`)

Required:

| Variable | Description | Example |
|----------|-------------|---------|
| `MONGO_URL` | MongoDB connection string | `mongodb://localhost:27017` or `mongodb+srv://user:pass@cluster.mongodb.net` |
| `MONGO_DB` | Database name | `code_arena` |
| `SECRET_KEY` | Key for signing JWTs (40+ chars, random) | `$(python -c 'import secrets; print(secrets.token_urlsafe(32))')` |

Optional (external service integration):

| Variable | Description | Example | Default |
|----------|-------------|---------|---------|
| `JUDGE0_API_URL` | Judge0 API URL | `https://judge0.maosuarez.com` | (required for code validation) |
| `JUDGE0_API_KEY` | Judge0 authentication token | `your-api-key` | (leave empty if not authenticated) |
| `JUDGE0_ALLOWED_HOSTS` | Allowed hosts for Judge0 (security) | `judge0.maosuarez.com,judge0.other.com` | `judge0.maosuarez.com` |
| `MQTT_HOST` | MQTT broker host | `mqtt.yourdomain.com` | (required for real-time leaderboard) |
| `MQTT_WS_PORT` | MQTT WebSocket port | `443` | `443` |
| `MQTT_WS_PATH` | MQTT WebSocket path | `/mqtt` | `/mqtt` |
| `MQTT_USERNAME` | MQTT user | `code-arena-backend` | (required if broker requires auth) |
| `MQTT_PASSWORD` | MQTT password | `your-password` | (required if broker requires auth) |
| `MQTT_TOPIC_PREFIX` | MQTT topic prefix | `code-arena` | `code-arena` |
| `CORS_ORIGINS` | Allowed CORS origins (comma-separated) | `https://my-frontend.com,https://admin.com` | Empty = proxy mode |
| `ADMIN_INITIAL_PASSWORD` | Initial password for admin@codearena.local | `admin123!` | (optional, for first deployment) |
| `VALIDATION_CODE` | Secret code for participant validation | `secret-code-123` | (optional) |
| `MCP_ENABLED` | Lets administrators connect an AI assistant (see [AI Administration](#ai-administration-mcp)) | `1` | Off |
| `PUBLIC_BASE_URL` | Public URL of the site, without trailing slash. Required when `MCP_ENABLED=1` | `https://my-site.com` | (none) |
| `PUBLIC_API_URL` | Public URL of the backend | `https://api.my-site.com` | `PUBLIC_BASE_URL` + `/api/backend` |

### Frontend (variables baked at build time)

In `docker-compose.yml` under `frontend.build.args`, or in `.env.local` for local development:

| Variable | Description | Example |
|----------|-------------|---------|
| `NEXT_PUBLIC_BASE_URL` | Backend base URL | `/backend` (local proxy) or `https://api.myapp.com` |
| `NEXT_PUBLIC_MQTT_WS_URL` | MQTT WebSocket URL | `wss://mqtt.yourdomain.com/mqtt` |
| `NEXT_PUBLIC_MQTT_TOPIC_PREFIX` | Topic prefix | `code-arena` |
| `NEXT_PUBLIC_MQTT_USERNAME` | MQTT user (browser) | `frontend-client` |
| `NEXT_PUBLIC_MQTT_PASSWORD` | MQTT password (browser) | (leave empty if possible) |

**Note**: `NEXT_PUBLIC_*` variables are injected at build time and cannot be changed at runtime without rebuilding.

### Example `.env` for Local Development

```bash
# MongoDB
MONGO_URL=mongodb://localhost:27017
MONGO_DB=code_arena

# Backend
SECRET_KEY=dev-secure-key-40-chars-minimum-123456
VALIDATION_CODE=organizer-secret-code
CORS_ORIGINS=

# Frontend proxy mode
NEXT_PUBLIC_BASE_URL=/backend
BACKEND_INTERNAL_URL=http://backend:8000
FRONTEND_PORT=3000

# MQTT
MQTT_HOST=mqtt.yourdomain.com
MQTT_WS_PORT=443
MQTT_WS_PATH=/mqtt
MQTT_USERNAME=code-arena-backend
MQTT_PASSWORD=your-mqtt-password
MQTT_TOPIC_PREFIX=code-arena
NEXT_PUBLIC_MQTT_WS_URL=wss://mqtt.yourdomain.com/mqtt
NEXT_PUBLIC_MQTT_TOPIC_PREFIX=code-arena
NEXT_PUBLIC_MQTT_USERNAME=
NEXT_PUBLIC_MQTT_PASSWORD=

# Judge0
JUDGE0_API_URL=https://judge0.maosuarez.com
JUDGE0_API_KEY=
```

---

## External Services

### MongoDB

**Local Development with Docker**:

```bash
docker run -d \
  -p 27017:27017 \
  -v mongo-data:/data/db \
  --name code-arena-mongo \
  mongo:7
```

**In Production (options)**:

#### Option 1 (Recommended): MongoDB Atlas M0 — free, no credit card required

The **M0** tier is free indefinitely: 512 MB storage, shared cluster, no cost and no credit card needed. More than sufficient for Code Arena (users, teams, competitions, and submissions are small documents).

1. **Create Account and Cluster**

   - Register at https://www.mongodb.com/cloud/atlas/register
   - *Create a deployment* → choose **M0 Free**.
   - Provider/region: closest to where your backend runs (lower query latency).
   - Cluster name: `code-arena` (or your preference).

2. **Create Database User**

   *Database Access* → *Add New Database User*:
   - Auth method: **Password**.
   - Role: `Read and write to any database` (or `readWrite` for `code_arena` only).
   - Generate a strong password and save it: it appears only once.

   > If the password contains special characters (`@ : / ? # [ ] %`), you must URL-encode them in the URI.
   > Simplest is to use an alphanumeric password generated by Atlas.

3. **Authorize Network Access**

   *Network Access* → *Add IP Address*:
   - If backend has a static IP (VPS, App Service with known outbound IP): add that IP.
   - If running on dynamic IP platforms (Vercel, shared App Service, ephemeral containers): use `0.0.0.0/0`. Security then relies on user/password and TLS, which Atlas requires.

4. **Copy Connection String**

   *Database* → *Connect* → *Drivers* → Python. You get something like:

   ```
   mongodb+srv://code-arena:<password>@code-arena.ab1cd.mongodb.net/?retryWrites=true&w=majority&appName=code-arena
   ```

   Replace `<password>` with the actual password and configure:

   ```
   MONGO_URL=mongodb+srv://code-arena:YOUR_PASSWORD@code-arena.ab1cd.mongodb.net/?retryWrites=true&w=majority
   MONGO_DB=code_arena
   ```

   The backend reads the database name from `MONGO_DB`, not the URI:
   no need to add a path to the connection string.

5. **Verify Connection** (with backend venv active)

   ```bash
   python - <<'PY'
   import asyncio, os
   from dotenv import load_dotenv
   from motor.motor_asyncio import AsyncIOMotorClient

   load_dotenv()
   async def main():
       c = AsyncIOMotorClient(os.environ["MONGO_URL"], serverSelectionTimeoutMS=10000)
       print(await c.admin.command("ping"))
       print("collections:", await c[os.environ["MONGO_DB"]].list_collection_names())
   asyncio.run(main())
   PY
   ```

   Should print `{'ok': 1.0}`. If fails with `ServerSelectionTimeoutError`, almost always it's *Network Access* (step 3) or wrong password.

6. **Bootstrap Empty Database**

   A new cluster has no collections or databases: that's normal and correct.
   MongoDB creates them on first write. What you need are **indexes** and an **admin account** — without admin and an empty database, there's no way to log in and create competitions.

   The backend does both automatically in the `lifespan` startup (`ensure_indexes()` + `seed_admin()` in `app/main.py`). **But on Vercel, ASGI lifespan events don't always run**, so don't rely on it:

   ```bash
   cd backend
   python scripts/bootstrap_db.py
   ```

   Run it once from your machine, with `.env` pointing to Atlas. It's idempotent. Prints created indexes and confirms admin.

   Requires `ADMIN_INITIAL_PASSWORD` defined; the user is `admin` / `admin@codearena.local`. Change that password after first login.

**M0 Tier Notes**:
- No automatic backups. To backup: `mongodump --uri="$MONGO_URL"`.
- Cluster pauses after ~60 days of total inactivity; reactivate from the dashboard.
- Requires `dnspython` (already in `requirements.txt`) to resolve `mongodb+srv://`.
- Max 500 connections. Backend limits pool with `MONGO_MAX_POOL_SIZE` (default 5, sized for Vercel: each serverless instance keeps its own pool, so 5 × ~80 concurrent instances = 400 connections, with margin). For single-process backends (docker-compose, VPS) raise to 20-50.
- CPU and IOPS are **shared with throttling**. That's the real limit, not storage. See "Event Day Preparation" below.

**Migrate Local Data to Atlas** (if you already have a development database):

```bash
mongodump --uri="mongodb://localhost:27017" --db=code_arena --out=/tmp/dump
mongorestore --uri="mongodb+srv://user:pass@cluster.mongodb.net" \
  --nsFrom='code_arena.*' --nsTo='code_arena.*' /tmp/dump
```

#### Event Day Preparation

On M0, the bottleneck is **not storage** (512 MB is plenty: documents are small), but **shared CPU with throttling**. Under live load, what crashes the cluster is unindexed queries, not data volume.

**1. Indexes — automatic, but verify them**

`ensure_indexes()` (in `backend/app/database.py`) creates them at startup:

| Collection | Index | Unique | Why |
|-----------|--------|--------|------|
| `competition` | `id` | yes | Most frequent system read |
| `teams` | `code` | yes | Team lookup on each submission |
| `users` | `email`, `username` | yes | Login and registration |
| `users` | `teamCode` | no | List team members |
| `testcases` | `problemId` | yes | Code validation |
| `maze_configs` | `competitionId` | yes | Maze loading |
| `maze_progress` | `competitionId + teamCode` | yes | Progress upsert (prevents duplicates in races) |

Check in Atlas → *Database* → *Browse Collections* → *Indexes* tab, or:

```bash
mongosh "$MONGO_URL" --eval 'db.getSiblingDB("code_arena").competition.getIndexes()'
```

If `ensure_indexes()` logs an `ERROR` at startup, you have pre-existing duplicate documents: clean them before the event (startup doesn't abort).

**2. Test with Real Load**

```bash
python scripts/e2e_playtest.py    # full flow against backend
```

Run it pointing to Atlas, not local Mongo: you want to measure network latency + shared tier throttling. Watch Atlas → *Metrics* graphs for *Opcounters* and *Connections* while it runs.

**3. Scale Up on Event Day and Down After**

The decisive lever if you expect dozens of concurrent teams. From the Atlas dashboard, you can upgrade the cluster to a dedicated tier (M10) and downgrade back to M0 after; you're charged per hour, so one competition day costs a couple of dollars. A dedicated tier gives you throttle-free CPU and automatic backups. Check current prices at https://www.mongodb.com/pricing before deciding.

Do this **the day before**, not during the event: tier change means failover and client reconnections.

**4. Backup Before Starting**

M0 has no automatic backups:

```bash
mongodump --uri="$MONGO_URL" --db=code_arena --out=backup-$(date +%F)
```

**5. Alerts**

In Atlas → *Alerts*, enable alerts for connections over 80% and high CPU. You'll know before teams see errors.

#### Option 2: Azure Cosmos DB (MongoDB API)

- In Azure Portal, create Cosmos DB with MongoDB API.
- Copy the primary connection string.
- Set `MONGO_URL`.

#### Option 3: Self-Hosted with MongoDB Installed

**Verify connection**:

```bash
# Install mongosh or use mongo client
mongosh "mongodb://localhost:27017/code_arena"
```

### Judge0

**For automatic code solution validation.**

#### Option 1: Public Instance (fast, limited)

Use the public instance: `https://judge0.maosuarez.com`

```
JUDGE0_API_URL=https://judge0.maosuarez.com
JUDGE0_API_KEY=  # Leave empty if no authentication required
```

**Limitations**: Rate limiting, no uptime guarantee.

#### Option 2: Self-Hosted (controlled, recommended for production)

Deploy Judge0 on your server or Azure Container Instances.

**Basic steps** (on Ubuntu server):

```bash
git clone https://github.com/judge0/judge0.git
cd judge0
cp .env.example .env
# Edit .env to configure redis, postgres, authentication
docker compose up -d
```

Then configure:
```
JUDGE0_API_URL=https://your-judge0.com
JUDGE0_API_KEY=your-api-key  # If configured with AUTHN_TOKEN in judge0.conf
```

**Documentation**: https://judge0.com/

### MQTT (Real-time Leaderboard)

**For real-time leaderboard updates without page refresh.**

#### Option 1: EMQX Cloud (Managed)

1. Create an account at https://www.emqx.com/
2. Create a deployment (free tier available)
3. Get credentials and WebSocket endpoint
4. Configure:

```
MQTT_HOST=your-instance.emqx.cloud
MQTT_WS_PORT=443
MQTT_WS_PATH=/mqtt
MQTT_USERNAME=user
MQTT_PASSWORD=password
NEXT_PUBLIC_MQTT_WS_URL=wss://your-instance.emqx.cloud/mqtt
```

#### Option 2: Self-Hosted EMQX (Docker)

```bash
docker run -d \
  -p 1883:1883 \
  -p 8883:8883 \
  -p 8083:8083 \
  -p 8084:8084 \
  --name emqx \
  emqx/emqx:latest
```

Configure in `.env`:

```
MQTT_HOST=localhost  # or server public IP
MQTT_WS_PORT=8083
MQTT_WS_PATH=/mqtt
```

#### Option 3: Mosquitto (Simple, Self-Hosted)

```bash
docker run -d \
  -p 1883:1883 \
  -p 9001:9001 \
  --name mosquitto \
  eclipse-mosquitto:latest
```

### AI Administration (MCP)

Administrators can manage tournaments by talking to an AI assistant. The backend serves an MCP server at
`{PUBLIC_API_URL}/mcp`, protected with OAuth: only administrators can authorize a connection.

**Activate it on Vercel**

1. Add `MCP_ENABLED=1` and `PUBLIC_BASE_URL=https://your-domain` to the project variables and redeploy.
2. Run `gh workflow run backend-db-bootstrap.yml` once. It creates the indexes that expire access codes, requests and activity.
3. Check that `https://your-domain/.well-known/oauth-authorization-server/api/backend` returns JSON.

`PUBLIC_BASE_URL` must be the exact domain you will use: requests to any other host are refused.
Outside Vercel, the backend and its `/.well-known/` paths must be reachable from the internet over HTTPS at `PUBLIC_API_URL`,
on the same host as the site. Proxy mode does not expose them.

**Connect Claude Desktop or claude.ai**

1. Settings → Connectors → Add custom connector. Paste the address shown in the admin panel, tab **IA**.
2. Sign in to CodeArena as an administrator and choose **Autorizar**.
3. In the connector permissions, allow the read-only tools and keep approval on for the rest, above all *Aplicar una acción confirmada*.

Claude Code: `claude mcp add --transport http codearena https://your-domain/api/backend/mcp`, then `/mcp` to sign in.

**What to know**

- Statements, solutions and team names that you consult go through the assistant. Emails, passwords and team codes are never sent.
- Drafts are private until published. Publishing, deleting, closing, extending, revealing and any change to a running tournament need confirmation.
- Revoke a connection from the admin panel, tab **IA**: its next call is refused. Removing someone's administrator permission has the same effect.
- The same tab lists what each assistant changed. Entries are kept for 180 days.
- To turn everything off, remove `MCP_ENABLED` and redeploy.

### Verify Connections

**MongoDB**:
```bash
mongosh "mongodb://localhost:27017/code_arena" --eval "db.ping()"
```

**Judge0**:
```bash
curl https://judge0.maosuarez.com/api/statuses
```

**MQTT**:
```bash
npm install -g mqtt-cli
mqtt-cli pub -h mqtt.yourdomain.com -p 1883 -t test/topic -m "hello"
```

---

## Post-Deployment Verification

### Health Checks

**Backend**:

```bash
curl http://localhost:8000/health
# Response: {"status":"ok"}

curl http://localhost:8000/docs
# Should open Swagger UI
```

**Frontend**:

```bash
curl http://localhost:3000
# Should return Next.js HTML
```

### Functionality Verification

1. **Registration and Login**

   ```bash
   # Create user
   curl -X POST http://localhost:8000/auth/signup \
     -H "Content-Type: application/json" \
     -d '{"email":"test@example.com","password":"password123","username":"testuser"}'

   # Login
   curl -X POST http://localhost:8000/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"test@example.com","password":"password123"}'
   ```

2. **Create Team**

   ```bash
   curl -X POST http://localhost:8000/teams/create \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer <your-token>" \
     -d '{"name":"My Team","maxMembers":5}'
   ```

3. **MongoDB**

   ```bash
   mongosh "mongodb://localhost:27017/code_arena" \
     --eval "db.users.countDocuments()"
   ```

4. **MQTT (if configured)**

   ```bash
   npm install -g mqtt-cli
   mqtt-cli pub -h mqtt.yourdomain.com -t "code-arena/ranking" -m '{"test":"data"}'
   ```

5. **Judge0 (if configured)**

   ```bash
   # Try a submission in the UI, or:
   curl -X POST https://judge0.maosuarez.com/submissions \
     -H "Content-Type: application/json" \
     -d '{
       "source_code":"print(1+1)",
       "language_id":71,
       "stdin":"",
       "expected_output":"2"
     }'
   ```

### Logs

**Backend (Docker)**:

```bash
docker logs code-arena-backend-1
```

**Backend (Vercel)**:

View logs at https://vercel.com → your project → Deployments → Function Logs

**Frontend (Docker)**:

```bash
docker logs code-arena-frontend-1
```

---

## Troubleshooting

### Backend Cannot Connect to MongoDB

**Symptom**: `ConnectionFailure` in backend logs.

**Solutions**:
1. Verify MongoDB is running: `docker ps | grep mongo`
2. Verify `MONGO_URL` is correct in `.env`
3. If using MongoDB Atlas, verify IP whitelist and credentials.

### Frontend Cannot Connect to Backend

**Symptom**: 404 errors or `Failed to fetch` in console.

**Solutions**:
1. Verify `NEXT_PUBLIC_BASE_URL` points to correct backend.
2. In docker-compose, verify `BACKEND_INTERNAL_URL` if using proxy mode.
3. Check that the backend service is actually running.

### Rate Limiting Blocks Requests

**Symptom**: 429 Too Many Requests responses.

**Solutions**:
1. Wait a few minutes.
2. Adjust limits in `backend/app/limiter.py` if needed.
3. Verify `CORS_ORIGINS` is not overly restricted.

### Judge0 Fails

**Symptom**: "Error connecting to judge" in UI.

**Solutions**:
1. Verify `JUDGE0_API_URL` is accessible: `curl https://judge0.maosuarez.com/api/statuses`
2. If self-hosted, verify Judge0 container is running.
3. If `JUDGE0_API_KEY` is required, verify it's correct in `.env`.

### MQTT Does Not Update Leaderboard

**Symptom**: Leaderboard doesn't update without page refresh.

**Solutions**:
1. Verify `NEXT_PUBLIC_MQTT_WS_URL` points to correct MQTT broker.
2. Verify MQTT credentials: `MQTT_USERNAME`, `MQTT_PASSWORD`.
3. In backend logs, look for `aiomqtt` errors.
4. Verify MQTT broker is running: `docker ps | grep mqtt` or `docker ps | grep emqx`.

### JWT Session Expires Too Fast

**Symptom**: User logged in but token expires sooner than expected.

**Solutions**:
1. JWT has fixed 120-minute TTL by design. See `backend/app/routes/auth.py`.
2. To increase, modify `ACCESS_TOKEN_EXPIRE_MINUTES` in code (requires rebuild).

---

## Production Deployment Checklist

Before deploying to production:

- [ ] `SECRET_KEY` is unique, long (40+ chars), and random. **Never** use example values.
- [ ] MongoDB is on secure instance (Atlas with whitelist, or private server).
- [ ] HTTPS is enabled on all endpoints.
- [ ] `CORS_ORIGINS` is configured for authorized domains only (or empty for proxy mode).
- [ ] Judge0 is available and authenticated if required.
- [ ] MQTT is available and authenticated.
- [ ] Logs are centralized (Sentry, DataDog, etc.).
- [ ] Database has backups configured.
- [ ] Rate limiting is tuned for expected traffic.
- [ ] Security headers are active (HSTS, CSP, X-Frame-Options).
- [ ] Passwords and credentials are in secrets, not in code.

---

## References

- **FastAPI**: https://fastapi.tiangolo.com/
- **Next.js**: https://nextjs.org/docs
- **MongoDB**: https://www.mongodb.com/docs/
- **Judge0**: https://judge0.com/
- **MQTT (EMQX)**: https://www.emqx.com/
- **Vercel**: https://vercel.com/docs
- **Docker**: https://docs.docker.com/

---

**Last updated**: August 2026
