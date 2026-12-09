# Software Requirements Specification (SRS)
## Theme 2: Inventory and Borrowing System

### 1. Stakeholder Problem & Context
The Computer Engineering Department manages valuable lab equipment, test hardware, microcontroller boards, and specialized development devices. Currently, tracking equipment checkout, availability, and active loans is handled informally or across uncoordinated spreadsheets. This leads to double-allocations, missing inventory, and unverified handoffs.

The **Inventory and Borrowing System** provides a reliable, centralized web platform to govern equipment loans. The system tracks item availability, enables department members to request gear, and ensures only authorized custodians can record and execute physical checkouts.

### 2. Actors & Responsibilities
- **Borrower (Department Member / Student / Faculty):**
  - Authenticates with department credentials.
  - Views the catalog of equipment with real-time availability status.
  - Submits a borrow request for an available item.
  - Views only their own active and historical loan requests.
  - Cannot record checkouts or alter catalog inventory.
- **Custodian (Equipment Administrator / Lab Staff):**
  - Authenticates with administrative privileges.
  - Oversees catalog inventory and equipment availability state.
  - Inspects all incoming loan requests across all borrowers.
  - Approves and records physical equipment checkout to transition requests into active loans.
  - Enforces exclusivity and availability constraints.

### 3. Product Scope & Explicit Exclusions
#### In Scope (Baseline & Three-Sprint Evolution):
- Real authentication with password hashing (`bcrypt >= 10` rounds) and JWT token lifecycle (`F-01`).
- Role-based authorization for Borrower and Custodian roles (`F-01`).
- Inventory item catalog with tri-state / maintenance status and single-item exclusivity (`F-02`, `DEF-01`).
- Full loan lifecycle: Request -> Custodian Checkout Approval (`dueAt` +7 days) -> Active Loan -> Return & Condition Grading (`GOOD`, `FAIR`, `DAMAGED` quarantine) -> Overdue Penalty Engine (`$5.00/day`) (`F-02`, `F-03`, `F-04`).
- Adaptive per-borrower concurrent loan quota (`BR-04`: max 2 `REQUESTED`/`ACTIVE` loans) and atomic multi-item batch borrowing (`F-05`).
- Real-time catalog keyword search & category/status filtering (`F-06`) and Custodian inventory audit & CSV/JSON reporting export (`F-07`).
- Automated unit, integration, regression, and NFR verification via Vitest + Supertest.

#### Explicit Exclusions (Out of Scope):
- Self-registration / email verification (seeded synthetic accounts are used).
- Automated barcode/RFID scanner hardware integration.
- External electronic payment gateway settlement (penalties are tracked and finalized internally as financial records).
- Third-party email / SMS notification dispatchers (in-app status alerts only).

*Note on Scope Evolution:* Penalty tracking and multi-item batch checkout were originally deferred out of Sprint 1 baseline scope, then formally brought into scope during Sprint 2 (`F-04`) and Sprint 3 (`F-05`) via Deliverable 2 contracts (PR #51).

---

### 4. Functional Requirements (FR)
- **FR-01 (Authentication):** The system shall allow registered users to authenticate securely using email and password, establishing a documented token session.
- **FR-02 (Identity Retrieval):** The system shall provide an endpoint to return the current user's profile and assigned role (`BORROWER` or `CUSTODIAN`).
- **FR-03 (Catalog Inspection):** The system shall permit authenticated borrowers and custodians to retrieve the list of inventory items with their current availability status.
- **FR-04 (Loan Request):** The system shall allow a borrower to submit a loan request for an available inventory item, creating a loan record with status `REQUESTED`, provided the borrower has not reached their maximum concurrent active/pending loan quota.
- **FR-05 (Custodian Checkout):** The system shall allow a custodian to approve a pending loan request, marking the loan as `ACTIVE` and updating the item's availability to false.
- **FR-06 (Personal Loan Retrieval):** The system shall allow a borrower to retrieve a list of only their own loan requests and active loans.
- **FR-07 (Custodian Loan Overview):** The system shall allow a custodian to view all loan requests and active loans across all borrowers.
- **FR-08 (Equipment Return & Condition Grading - Sprint 2):** The system shall permit a custodian to check in an active equipment loan (`POST /api/loans/:id/return`), record the physical condition assessment (`GOOD`, `FAIR`, or `DAMAGED`), add return notes, and automatically update item availability status.
- **FR-09 (Due Dates & Overdue Penalty Engine - Sprint 2):** The system shall assign a return due timestamp (`dueAt`, default 7 calendar days) upon checkout approval, detect overdue loans past `dueAt`, and compute accrued daily overdue penalty fines.
- **FR-10 (Multi-Item Batch Borrowing - Sprint 3):** The system shall allow an authenticated borrower to submit a single transactional batch request (`POST /api/loans/batch`) for up to 2 items simultaneously, ensuring atomic insertion and strict quota enforcement.
- **FR-11 (Inventory Search & Filter - Sprint 3):** The system shall allow authenticated users to search equipment by keyword (`title`, `serialNumber`, or `category`) and filter items by category and real-time catalog status (`AVAILABLE`, `PENDING_APPROVAL`, `CHECKED_OUT`, `MAINTENANCE`) via `GET /api/items` and dashboard filter controls.
- **FR-12 (Inventory Audit Log & Reporting Export - Sprint 3):** The system shall allow an authenticated `CUSTODIAN` to inspect inventory/loan audit summary metrics and export historical loan records (including item metadata, borrower identity, loan status, condition grade, penalty fine, and lifecycle timestamps) in `CSV` or `JSON` format via `GET /api/custodian/export`.

---

### 5. Business Rules (BR)
- **BR-01 (Single-Item Exclusivity):** An item can only have at most one active loan or pending request at any given time. If `item.isAvailable == false`, any request or checkout attempt on that item must be rejected.
- **BR-02 (No Duplicate Active Loans):** The system shall reject duplicate requests or checkouts for the same physical item while a loan is in `REQUESTED` or `ACTIVE` status.
- **BR-03 (Role Segregation for Checkout):** Only users with the `CUSTODIAN` role are authorized to execute the checkout operation (`POST /api/loans/:id/checkout`). Borrowers attempting this operation must receive an HTTP `403 Forbidden`.
- **BR-04 (Per-Borrower Concurrent Loan Quota - Adaptive Maintenance):** An authenticated `BORROWER` may hold at most **2 concurrent loans** in `REQUESTED` or `ACTIVE` status combined. If a borrower currently holds 2 loans across these statuses, any subsequent borrow request shall be rejected with `HTTP 409 Conflict`, error payload `{"error": "LOAN_LIMIT_EXCEEDED", "message": "Borrower has reached the maximum limit of 2 concurrent loans (pending or active)."}`, and zero database rows shall be inserted. Loans with status `RETURNED` or `CANCELLED` do not count toward this limit.
- **BR-05 (Ownership Data Isolation):** A borrower cannot inspect or modify another borrower's loan details. Unrelated borrower requests to private loan records must be rejected with HTTP `403 Forbidden`.
- **BR-06 (Custodian Return Exclusivity - Sprint 2):** Only users with the `CUSTODIAN` role are authorized to execute the return and check-in operation (`POST /api/loans/:id/return`). Borrowers attempting return receive HTTP `403 Forbidden`. Non-active loans cannot be returned (HTTP `409 Conflict`).
- **BR-07 (Damaged Condition Quarantine - Sprint 2):** When an item is returned with `conditionGrade == 'DAMAGED'`, the item state shall transition to `isAvailable = false` and status `MAINTENANCE`. Only items returned in `GOOD` or `FAIR` condition shall return to `isAvailable = true` (`AVAILABLE`).
- **BR-08 (Overdue Penalty Formula - Sprint 2):** For active loans exceeding `dueAt`, the overdue penalty fine is calculated as: `fine = max(0, ceil((now - dueAt) / (1000 * 60 * 60 * 24))) * 5.00` ($5.00 per elapsed calendar day).
- **BR-09 (Atomic Batch Validation - Sprint 3):** In a batch borrow request (`POST /api/loans/batch`), all items must be available and the total items in the batch plus the borrower's currently held active/pending loans must not exceed 2. If any item is unavailable or the limit is exceeded, the entire transaction rolls back with zero rows persisted (HTTP `409 Conflict`).

---

### 6. Acceptance Criteria (AC)
- **AC-01:** Valid email and password authentication yields a signed JWT with 24-hour expiry and HTTP 200 OK.
- **AC-02:** Invalid credentials return HTTP 401 Unauthorized without leaking sensitive user details.
- **AC-03:** Logout invalidates client-side session token.
- **AC-04:** Protected endpoints reject missing or malformed tokens with HTTP 401 Unauthorized.
- **AC-05:** Borrower attempting Custodian checkout receives HTTP 403 Forbidden.
- **AC-06:** Passwords in database are hashed with bcrypt (salt rounds >= 10).
- **AC-07:** Item catalog lists all items with real-time availability and tri-state status (`AVAILABLE`, `PENDING_APPROVAL`, `CHECKED_OUT`).
- **AC-08:** Borrower loan request creates loan record in `REQUESTED` status with HTTP 201 Created.
- **AC-09:** Requesting an unavailable item returns HTTP 409 Conflict with item unavailable message.
- **AC-10:** Duplicate loan request for already requested item returns HTTP 409 Conflict.
- **AC-11:** Borrower inspecting loans receives only loans associated with their own `borrowerId`.
- **AC-12:** Custodian checkout transitions loan from `REQUESTED` to `ACTIVE` and sets `item.isAvailable = false`.
- **AC-13 (Quota Baseline Allowed Request):** An authenticated borrower holding 0 or 1 active/pending loans submitting a request for an available item shall succeed with HTTP 201 Created and loan status `REQUESTED`.
- **AC-14 (Quota Limit Rejection):** An authenticated borrower holding 2 active/pending loans submitting a 3rd borrow request shall be rejected with HTTP 409 Conflict and error code `LOAN_LIMIT_EXCEEDED`, and zero database rows shall be inserted.
- **AC-15 (Return - Good/Fair Condition):** Custodian checking in an active loan with condition `GOOD` or `FAIR` transitions loan to `RETURNED`, records `returnedAt`, and restores `item.isAvailable = true` (`AVAILABLE`), freeing the borrower's loan quota.
- **AC-16 (Return - Damaged Condition Quarantine):** Custodian checking in an active loan with condition `DAMAGED` transitions loan to `RETURNED`, but places the item into maintenance (`item.isAvailable = false`, status `MAINTENANCE`).
- **AC-17 (Return - Authorization & State Guard):** Borrower calling `POST /api/loans/:id/return` receives HTTP 403 Forbidden. Attempting return on a non-ACTIVE loan receives HTTP 409 Conflict.
- **AC-18 (Due Date Assignment on Checkout):** Upon Custodian checkout approval, system sets `loan.dueAt` to 7 days from the checkout timestamp.
- **AC-19 (Overdue Calculation):** If current date exceeds `loan.dueAt`, loan displays `OVERDUE` indicator and computes daily accrued fine ($5.00/day).
- **AC-20 (Batch Borrow Atomic Success):** Borrower with 0 active loans submitting batch of 2 available items receives HTTP 201 Created with 2 loan records created in `REQUESTED` status.
- **AC-21 (Batch Borrow Quota Violation):** Borrower submitting batch where (batch size + current active loans) > 2 receives HTTP 409 Conflict `LOAN_LIMIT_EXCEEDED`, and zero rows are inserted.
- **AC-22 (Batch Borrow Partial Availability Rollback):** If 1 of the items in a batch request is already checked out, the entire batch request fails with HTTP 409 Conflict, and zero items are requested.
- **AC-23 (Catalog Keyword Search):** Authenticated Borrowers and Custodians calling `GET /api/items?q=<keyword>` (or entering a search query in the UI) receive matching items filtered case-insensitively across `title`, `serialNumber`, and `category`; non-matching searches return an empty list (`[]`) with HTTP `200 OK`, and clearing filters restores the full catalog.
- **AC-24 (Catalog Category/Status Filter & Boundary Handling):** Filtering `GET /api/items` by `category` and/or `status` (`AVAILABLE`, `PENDING_APPROVAL`, `CHECKED_OUT`, `MAINTENANCE`) returns items matching all supplied predicates while preserving `DEF-01` and `BR-07` statuses. Supplying an unrecognized `status` filter returns HTTP `400 Bad Request` (`INVALID_FILTER`). Unauthenticated requests return HTTP `401 Unauthorized`.
- **AC-25 (Custodian Audit Export - CSV & JSON):** An authenticated `CUSTODIAN` calling `GET /api/custodian/export?format=csv` (default) or `format=json` receives HTTP `200 OK` containing loan audit records (`loanId`, `itemTitle`, `serialNumber`, `category`, `borrowerName`, `borrowerEmail`, `status`, `conditionGrade`, `penaltyFine`, `requestedAt`, `checkedOutAt`, `dueAt`, `returnedAt`). Requesting an unsupported `format` returns HTTP `400 Bad Request` (`INVALID_FORMAT`).
- **AC-26 (Audit Export RBAC & Authentication Guard):** Calling `GET /api/custodian/export` without a valid JWT returns HTTP `401 Unauthorized`; calling it with a `BORROWER` JWT returns HTTP `403 Forbidden` (`AUTH_FORBIDDEN`).

---

### 7. Non-Functional Requirements (NFR)
- **NFR-01 (Credential Security):** Passwords must never be stored in plaintext. Passwords must be hashed using a standard cryptographic function (`bcrypt` with at least 10 salt rounds) before database persistence. Verified by backend unit/integration tests in Sprint 1 (`TEST-AUTH-05`).
- **NFR-02 (Access Control Enforcement):** Unauthenticated requests to protected endpoints (including post-Sprint-1 endpoints `/api/loans/batch`, `/api/loans/:id/return`, `/api/custodian/export`, and `/api/items`) must be rejected with HTTP `401 Unauthorized` without leaking internal data (`TEST-AUTH-03`, `TEST-SRC-02`, `TEST-EXP-02`).
- **NFR-03 (Response Latency):** Core API operations (`login`, `catalog fetch/search`, `loan request`, `checkout`, and `audit export`) shall complete within 300ms under local testing conditions (`TEST-PERF-01`).

---

### 8. Significant Assumptions & Design Decisions
1. **Monolithic Architecture:** A single Node.js/Express backend serving a REST API to a React Single Page Application (SPA), using Prisma ORM with PostgreSQL 16 (containerized locally via Docker and hosted on Cloud SQL in GCP production).
2. **Item Tracking Model:** Equipment is tracked as individual unique assets (with distinct serial/asset numbers) rather than pooled stock quantities.
3. **Session Management:** Stateless JSON Web Tokens (JWT) passed via the `Authorization: Bearer <token>` header, verified on every protected request by Express middleware.
