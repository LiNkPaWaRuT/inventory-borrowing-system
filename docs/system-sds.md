# System-Level Software Design Specification (SDS)

## 1. System Architecture & Stack Overview

The Inventory and Borrowing System follows a 3-tier architecture implemented as a clean modular monolith:
1. **Presentation Layer (UI):** React Single Page Application (built with Vite), providing dedicated views for Borrowers and Custodians (`Login.tsx`, `BorrowerDashboard.tsx`, `CustodianDashboard.tsx`), client-side routing, and token handling.
2. **Application / API Layer:** Node.js with Express.js exposing a RESTful JSON/CSV API. Business logic, input validation, authentication (JWT), and authorization middleware are strictly enforced here.
3. **Data Layer:** PostgreSQL 16 (containerized locally via Docker and hosted on Cloud SQL in GCP production) managed through **Prisma ORM** with reproducible migrations and seeding.

### 1.1 Complete Feature Inventory (`F-01` to `F-07`)

| Feature ID | Feature Name | Sprint / Milestone | Mapped Requirements | Backend Endpoints | Frontend Components |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`F-01`** | Authentication & Role-Based Access Control | Sprint 1 | `FR-01`, `FR-02`, `BR-03`, `NFR-01`, `NFR-02` | `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/custodian/check` | `Login.tsx`, `AuthContext.tsx` |
| **`F-02`** | Equipment Catalog, Borrow Request & Checkout | Sprint 1 + Labs 6–7 (`DEF-01`, `BR-04`) | `FR-03`–`FR-07`, `BR-01`–`BR-05` | `GET /api/items`, `POST /api/loans/request`, `GET /api/loans/my-loans`, `GET /api/loans/:id`, `GET /api/custodian/loans`, `POST /api/loans/:id/checkout` | `BorrowerDashboard.tsx`, `CustodianDashboard.tsx` |
| **`F-03`** | Equipment Return & Physical Condition Grading | Sprint 2 (`D2-02`) | `FR-08`, `BR-06`, `BR-07` | `POST /api/loans/:id/return` | `CustodianDashboard.tsx` (Return Modal & Maintenance Badges) |
| **`F-04`** | Loan Due Dates & Overdue Penalty Engine | Sprint 2 (`D2-03`) | `FR-09`, `BR-08` | Checkout (`dueAt`), `GET /api/loans/my-loans`, `GET /api/custodian/loans`, Return (`penaltyFine`) | `BorrowerDashboard.tsx`, `CustodianDashboard.tsx` (`OVERDUE` Badges & Fines) |
| **`F-05`** | Multi-Item Batch Borrowing | Sprint 3 (`D2-04`) | `FR-10`, `BR-04`, `BR-09` | `POST /api/loans/batch` | `BorrowerDashboard.tsx` (Multi-Select Cart & Quota Bar) |
| **`F-06`** | Catalog Search & Category/Status Filtering | Sprint 3 (`FD-02`) | `FR-11`, `AC-23`, `AC-24` | `GET /api/items?q=&category=&status=` | `BorrowerDashboard.tsx`, `CustodianDashboard.tsx` |
| **`F-07`** | Inventory Audit Log & Reporting Export | Sprint 3 (`FD-03`) | `FR-12`, `AC-25`, `AC-26` | `GET /api/custodian/export` | `CustodianDashboard.tsx` (Audit KPI Strip & Export Button) |

```mermaid
flowchart TD
    subgraph Client ["Frontend (React + Vite)"]
        UI_Login["Login & Auth View"]
        UI_Borrower["Borrower Catalog & Loans"]
        UI_Custodian["Custodian Management Dashboard"]
    end

    subgraph Server ["Backend (Node.js + Express)"]
        Router["Express Router (/api)"]
        AuthMid["Auth & RBAC Middleware"]
        AuthCtrl["Auth Controller"]
        ItemCtrl["Item Controller"]
        LoanCtrl["Loan Controller (Domain Rules)"]
    end

    subgraph Storage ["Persistence Layer (Prisma ORM)"]
        Prisma["Prisma Client"]
        DB[(SQLite / PostgreSQL Database)]
    end

    Client -->|HTTP / JSON (Bearer Token)| Router
    Router --> AuthMid
    AuthMid --> AuthCtrl
    AuthMid --> ItemCtrl
    AuthMid --> LoanCtrl
    AuthCtrl --> Prisma
    ItemCtrl --> Prisma
    LoanCtrl --> Prisma
    Prisma --> DB
```

---

## 2. Data Model & Entity-Relationship Design

```mermaid
erDiagram
    User ||--o{ Loan : "requests / borrows"
    Item ||--o{ Loan : "is borrowed in"

    User {
        string id PK
        string email UK
        string passwordHash
        string name
        string role "BORROWER | CUSTODIAN"
        datetime createdAt
    }

    Item {
        string id PK
        string title
        string serialNumber UK
        string category
        boolean isAvailable
        string status "AVAILABLE | PENDING_APPROVAL | CHECKED_OUT | MAINTENANCE"
        datetime createdAt
    }

    Loan {
        string id PK
        string itemId FK
        string borrowerId FK
        string status "REQUESTED | ACTIVE | RETURNED | OVERDUE"
        string conditionGrade "GOOD | FAIR | DAMAGED"
        string returnNotes
        float penaltyFine
        datetime requestedAt
        datetime checkedOutAt
        datetime dueAt
        datetime returnedAt
    }
```

### Constraints & Integrity Rules:
- `User.email`: Unique, non-null.
- `Item.serialNumber`: Unique, non-null.
- `Item.isAvailable`: Defaults to `true`. Set to `false` when an active loan exists.
- `Loan.status`: Enum `REQUESTED`, `ACTIVE`, `RETURNED`.

---

## 3. UI, API & Access Conventions

### 3.1 Authentication & Token Lifecycle
- Tokens are JSON Web Tokens (JWT) signed with a server-side secret (`JWT_SECRET`).
- Payload contains `{ userId: string, role: string, email: string }`.
- Token expiry: 24 hours.
- Clients attach the token via header: `Authorization: Bearer <token>`.
- `POST /api/auth/logout`: Client purges token from storage; server marks token invalid if utilizing a blacklist table.

### 3.2 Role & Permission Matrix

| Protected Operation | Endpoint Path | Method | Borrower Access | Custodian Access | Business Rule Enforced |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Authenticate** | `/api/auth/login` | POST | Allowed | Allowed | Valid credentials |
| **Current User** | `/api/auth/me` | GET | Allowed | Allowed | Token required |
| **View & Filter Catalog (Sprint 1/3)** | `/api/items` (`?q=&category=&status=`) | GET | Allowed | Allowed | Authenticated user; validates status enum (`400` if invalid) |
| **Request Loan** | `/api/loans/request` | POST | **Allowed** | Denied | `item.isAvailable == true`, `BR-01`, `BR-02`, `BR-04` (max 2 active loans) |
| **Batch Request (Sprint 3)** | `/api/loans/batch` | POST | **Allowed** | Denied | Atomic transaction, max 2 items, `BR-04`, `BR-09` |
| **View My Loans**| `/api/loans/my-loans`| GET | **Allowed** | Allowed | Borrower sees only own records |
| **Inspect Single Loan** | `/api/loans/:id` | GET | **Owner Only** | **Allowed** | `BR-05`: Cross-borrower access rejected (`403`) |
| **View All Loans**| `/api/custodian/loans`| GET | **Forbidden (403)** | **Allowed** | Restricted to Custodian |
| **Audit Export (Sprint 3)** | `/api/custodian/export` (`?format=csv\|json`) | GET | **Forbidden (403)** | **Allowed** | `FR-12`: Custodian audit CSV/JSON export (`400` on invalid format) |
| **Record Checkout**| `/api/loans/:id/checkout`| POST | **Forbidden (403)** | **Allowed** | Item must be available; transitions to `ACTIVE`; sets `dueAt` |
| **Check-in Return (Sprint 2)**| `/api/loans/:id/return`| POST | **Forbidden (403)** | **Allowed** | Restores availability (or maintenance if damaged), clears quota |

### 3.3 API Error Response Standard
All API errors return consistent JSON:
```json
{
  "success": false,
  "error": {
    "code": "ITEM_UNAVAILABLE",
    "message": "Item is already checked out or has an active request."
  }
}
```

For loan quota violations (`BR-04`), `POST /api/loans/request` returns `HTTP 409 Conflict`:
```json
{
  "error": "LOAN_LIMIT_EXCEEDED",
  "message": "Borrower has reached the maximum limit of 2 concurrent loans (pending or active)."
}
```

### 3.4 Borrower Dashboard UI Quota Integration
In `BorrowerDashboard.tsx`:
- The client counts active loans where `loan.status === 'REQUESTED' || loan.status === 'ACTIVE'`.
- The UI renders an active quota indicator badge: `Active Loans: {activeLoanCount} / 2`.
- When an attempt to borrow returns `409` with error `LOAN_LIMIT_EXCEEDED`, the UI displays a dismissible warning alert advising the borrower to await Custodian check-in or return existing equipment.

### 3.5 Return & Condition Grading Contract (Sprint 2 / F-03)
Endpoint: `POST /api/loans/:id/return`
Headers: `Authorization: Bearer <custodian_jwt>`
Payload:
```json
{
  "conditionGrade": "GOOD | FAIR | DAMAGED",
  "returnNotes": "Optional inspection notes"
}
```
Responses:
- `200 OK`: Loan status -> `RETURNED`, item availability restored (or `MAINTENANCE` if damaged).
  ```json
  {
    "success": true,
    "message": "Equipment return successfully recorded.",
    "loan": { "id": "...", "status": "RETURNED", "conditionGrade": "GOOD" },
    "item": { "id": "...", "isAvailable": true, "status": "AVAILABLE" }
  }
  ```
- `403 Forbidden`: If called by `BORROWER` role.
- `409 Conflict`: If loan is not currently in `ACTIVE` status.

### 3.6 Multi-Item Batch Request Contract (Sprint 3 / F-05)
Endpoint: `POST /api/loans/batch`
Headers: `Authorization: Bearer <borrower_jwt>`
Payload:
```json
{
  "itemIds": ["item-id-1", "item-id-2"]
}
```
Responses:
- `201 Created`: All items requested successfully inside a single database transaction.
- `409 Conflict`: If total batch size + existing active/requested loans > 2 (`LOAN_LIMIT_EXCEEDED`), or if any item in the batch is unavailable (`ITEM_UNAVAILABLE`). Entire transaction rolled back.

### 3.7 Catalog Search & Category/Status Filter Contract (Sprint 3 / F-06)
Endpoint: `GET /api/items?q=<keyword>&category=<category>&status=<status>`
Headers: `Authorization: Bearer <jwt>`
Query Parameters (all optional, combinable via logical `AND`):
- `q`: Case-insensitive substring matched against `title`, `serialNumber`, or `category`.
- `category`: Exact category filter (ignoring `'ALL'`).
- `status`: Real-time catalog status (`AVAILABLE`, `PENDING_APPROVAL`, `CHECKED_OUT`, `MAINTENANCE`, or `'ALL'`).

Responses:
- `200 OK`: `{ "success": true, "items": [ ... ] }` with computed `catalogStatus`, `isAvailable`, and `hasPendingOrActiveLoan`.
- `400 Bad Request`: If `status` is provided and not one of the allowed enum values:
  ```json
  {
    "success": false,
    "error": {
      "code": "INVALID_FILTER",
      "message": "Invalid status filter. Allowed values: AVAILABLE, PENDING_APPROVAL, CHECKED_OUT, MAINTENANCE."
    }
  }
  ```
- `401 Unauthorized`: If authentication token is missing or invalid.

UI Integration (`BorrowerDashboard.tsx` & `CustodianDashboard.tsx`):
- Renders keyword search input, category dropdown, status dropdown, and a "Clear Filters" recovery control when no rows match or user resets search.

### 3.8 Inventory Audit Summary & Reporting Export Contract (Sprint 3 / F-07)
Endpoint: `GET /api/custodian/export?format=csv|json` (default: `csv`)
Headers: `Authorization: Bearer <custodian_jwt>`
Responses:
- `200 OK` (`format=csv`): Returns `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="inventory-audit-report.csv"` with columns:
  `loanId,itemTitle,serialNumber,category,borrowerName,borrowerEmail,status,conditionGrade,penaltyFine,requestedAt,checkedOutAt,dueAt,returnedAt`
- `200 OK` (`format=json`): Returns audit summary metrics (`totalLoans`, `activeLoans`, `overdueLoans`, `returnedLoans`, `damagedItems`, `totalPenaltyFines`) and full loan `records` array.
- `400 Bad Request`: If `format` is neither `csv` nor `json` (`code: "INVALID_FORMAT"`).
- `401 Unauthorized`: If missing/invalid JWT.
- `403 Forbidden`: If called by `BORROWER` role (`AUTH_FORBIDDEN`).

UI Integration (`CustodianDashboard.tsx`):
- Displays audit summary KPIs and a "Download CSV Audit Report" button triggering authenticated export download with user error/success feedback.

---

## 4. Configuration & Deployment Design
- All secrets and configuration variables are externalized via `.env` (or GCP Secret Manager in production).
- Database URL: `postgresql://postgres:postgrespassword@localhost:5432/inventory_dev?schema=public` (for local Docker PostgreSQL) or Cloud SQL socket connection string in GCP production.
- Containerization: Monolith is containerized with a multi-stage Dockerfile (build client -> run Express serving static build and API) deployed via GitHub Actions (`deploy.yml`) with Workload Identity Federation to GCP Cloud Run.
