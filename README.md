# Inventory and Borrowing System (CPE 334 — Team Egoist)

A full-stack **Department Inventory & Equipment Borrowing System** built for **CPE 334: Introduction to Software Engineering in the Age of AI Agents** (Semester 1/2026, KMUTT, Section 31).

- **Team Egoist:** Kawinpob Amnuaywittayakul (`67070503403`, `@2addseap`) & Pawarut Kumnungwut (`67070503422`, `@LiNkPaWaRuT`)
- **Repository:** https://github.com/LiNkPaWaRuT/inventory-borrowing-system
- **Live Cloud Run URL:** https://inventory-service-x6zw5ksjsa-as.a.run.app

---

## 1. Core Features (Sprints 1–3)

- **F-01 — Authentication & RBAC:** Email/password login with `bcrypt` hashing, stateless JWT sessions (24h expiry), and `BORROWER` / `CUSTODIAN` role guards.
- **F-02 — Equipment Catalog & Borrowing:** Real-time catalog with tri-state availability (`AVAILABLE`, `PENDING_APPROVAL`, `CHECKED_OUT`, `MAINTENANCE`), single-item exclusivity (`BR-01`, `BR-02`), and max-2 concurrent loan quota (`BR-04`).
- **F-03 — Equipment Return & Condition Grading:** Custodian check-in (`POST /api/loans/:id/return`) with `GOOD`, `FAIR`, and `DAMAGED` grading (quarantines damaged items to `MAINTENANCE`) and quota restoration.
- **F-04 — Due Dates & Overdue Penalty Engine:** Automatic 7-day `dueAt` assignment on checkout, `OVERDUE` detection, and daily `$5.00/day` accrued fine calculation (`BR-08`).
- **F-05 — Multi-Item Batch Borrowing:** Atomic transactional batch requests (`POST /api/loans/batch`) enforcing exclusivity and the max-2 loan cap (`BR-09`).
- **F-06 — Catalog Search & Filtering:** Case-insensitive keyword search (`q`) and category/status filtering (`GET /api/items?q=&category=&status=`).
- **F-07 — Inventory Audit Log & Export:** Custodian-only audit summary KPIs and CSV/JSON export (`GET /api/custodian/export?format=csv|json`).

---

## 2. Tech Stack & Runtime Dependencies

- **Frontend:** React 18, TypeScript, Vite (`src/`)
- **Backend:** Node.js 20+, Express 4, TypeScript (`server/`)
- **Database & ORM:** PostgreSQL 16 (Cloud SQL in production, Docker locally) + Prisma ORM 5.22 (`prisma/`)
- **Testing:** Vitest + Supertest (`tests/`)
- **CI/CD & Hosting:** Docker multi-stage build, GitHub Actions (`ci-docker.yml`, `deploy.yml`), Google Cloud Run (`asia-southeast1`) via Workload Identity Federation (WIF)

---

## 3. Environment Variables (`.env`)

Copy `.env.example` to `.env` before running locally. **Never commit real passwords, tokens, or production secrets.**

```env
DATABASE_URL="postgresql://postgres:postgrespassword@localhost:5432/inventory_dev?schema=public"
PORT=5001
JWT_SECRET="example-jwt-secret-replace-in-env"
NODE_ENV=development
```

---

## 4. Local Setup, Build, Migration & Test Commands

```bash
# 1. Install dependencies
npm ci

# 2. Start local PostgreSQL 16 (via Docker Compose)
docker compose up -d db

# 3. Generate Prisma Client, apply migrations, and seed synthetic test data
npx prisma generate
npx prisma migrate deploy
npm run db:seed

# 4. Run full automated Vitest suite (30 tests across auth, borrowing, search, export, latency)
npm test

# 5. Build production TypeScript + Vite bundle
npm run build

# 6. Run full-stack app in Docker (optional)
docker compose up --build
```

---

## 5. Cloud Run Deployment Procedure

Deployments to Google Cloud Run are automated via `.github/workflows/deploy.yml` on every merge to `main`:
1. Reusable CI (`ci-docker.yml`) runs offline deploy script tests, Prisma migrations/seed against PostgreSQL 16, all 30 Vitest tests, `npm run build`, and `docker build`.
2. Authenticates to GCP via Workload Identity Federation (`WIF_PROVIDER`, `WIF_SERVICE_ACCOUNT`).
3. Pushes the container image to Artifact Registry (`asia-southeast1-docker.pkg.dev`) and deploys `inventory-service` to Cloud Run (`asia-southeast1`) with Cloud SQL + Secret Manager integration.

---

## 6. Synthetic Test Accounts (Local & UAT)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Custodian** | `custodian@example.com` | `Password123!` |
| **Borrower 1** | `borrower1@example.com` | `Password123!` |
| **Borrower 2** | `borrower2@example.com` | `Password123!` |
