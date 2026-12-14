# LabKit — College Lab Equipment Borrowing & Return System

LabKit is a responsive, zero-dependency static web application built with plain HTML, CSS, and vanilla JavaScript for managing college lab equipment borrowing, staff approvals, returns, and overdue fine tracking. All state is persisted locally in browser `localStorage`.

---

## Project Structure

- `index.html` — Semantic SPA markup for the 4 views (`Equipment`, `Request`, `My Requests`, `Lab Desk`), header `"Today"` badge, mobile bottom navigation bar, confirmation modal, and toast region.
- `styles.css` — Mobile-first responsive CSS using custom properties (light & dark themes), status badges, overdue row highlights, and responsive tables that collapse into stacked cards on mobile (`<= 640px`).
- `logic.js` — Pure business logic, date arithmetic (`YYYY-MM-DD` local/UTC-safe), strict request validation, state transitions, dashboard metrics, and CSV export helpers.
- `storage.js` — Defensive `localStorage` persistence layer that seeds 12 sample equipment items on first load and recovers gracefully if stored data is missing or corrupted.
- `app.js` — Hash-based view router (`#equipment`, `#request`, `#my-requests`, `#lab-desk`), DOM rendering, event handlers, toast notifications, and modal confirmation flow.
- `TEST_CHECKLIST.md` — Manual verification checklist covering every business rule and edge case.

---

## Completed Features

### Core Features
- **Equipment Inventory (`#equipment`)**:
  - Seeded once on first load with 12 items across 5 categories (`Microcontroller`, `Instruments`, `Sensors`, `Accessories`, `Tools`), with `Oscilloscope` initialized at `0 / 2` available (`Out of Stock`).
  - Live case-insensitive search by name, category filter dropdown, and `"Available only"` checkbox (all three combine).
  - Disabled `"Out of Stock"` button for 0-available items and `"Request"` button that preselects the chosen item on the Borrow Request form.
  - Friendly empty state with `"Clear filters"` action.
- **Borrow Request Form (`#request`)**:
  - Strict JS + HTML validation with inline field and form-level error messages:
    - Trimmed student name (letters, spaces, dots, hyphens only; min 2 chars & 2 letters).
    - Alphanumeric roll number (min 3 chars, normalized to uppercase).
    - Item required and cannot be Out of Stock.
    - Quantity must be a whole number `1..2` and `<=` current available units.
    - Borrow date `>= getToday()`.
    - Return date `0..7` days after borrow date.
    - Max **3 active requests** (`Pending` or `Approved`) per roll number.
    - Blocks duplicate active requests (`Pending` or `Approved`) for the same item by the same student.
  - Creates requests as `Pending` with auto-incremented IDs (`REQ-0001`, `REQ-0002`, ...) without reducing available stock until approved.
- **My Requests (`#my-requests`)**:
  - Auto-fills the last submitted roll number and lists matching requests with colour-coded status badges, live or frozen fines (`Rs. X`), and red `"Overdue (X days)"` badges.
  - `"Cancel"` button shown only for `Pending` requests, guarded by an accessible confirmation modal.
- **Lab Desk (`#lab-desk`)**:
  - Filter tabs (`Pending`, `Approved`, `All`) with counts and live search by roll number, request ID, or student name.
  - `"Approve"` re-checks stock at approval time (`"Only X units available, cannot approve"` if insufficient) and deducts `availableUnits`.
  - `"Reject"` marks a request `Rejected` with no stock change.
  - `"Mark as Returned"` restores stock (clamped to `totalUnits`), records `returnedOn = getToday()`, and freezes the final fine (`max(0, returnedOn - returnDate) * 10`).
- **Global `"Today"` & Overdue Fine System**:
  - Single `getToday()` helper used across past-date checks, overdue status (`getToday() > returnDate`), and live fine calculation (`Rs. 10/day`).
  - Header `"Today: YYYY-MM-DD"` badge reflects either the local calendar date or the simulated date.

### Optional Enhancements Implemented
- **Lab Overview Dashboard**: Live KPI cards on Lab Desk for Units Issued, Overdue Requests, Most Borrowed Item, and Total Fines Collected.
- **CSV Export**: `"Export CSV"` button on Lab Desk downloads full request history with overdue and fine columns.
- **Dark Mode Toggle**: Accessible header toggle persisted in `localStorage`.

---

## AI Tools Used

- Built and verified with **Google Antigravity** (Gemini 4 Hydrogen) for architecture design, pure logic implementation, responsive UI styling, automated unit testing, and browser verification.

---

## Known Issues / Limitations

- **Client-side only**: Data lives in the browser's `localStorage` on a single device/browser profile; clearing site data resets the inventory to the 12 seeded items.
- **No authentication**: The Lab Desk view is openly accessible without staff login, per specification.

---

## How to Run Locally

Because LabKit uses plain HTML, CSS, and classic deferred scripts with no build step:

1. **Recommended (Local HTTP Server)**:
   ```bash
   python3 -m http.server 4173 --bind 127.0.0.1
   ```
   Then open `http://127.0.0.1:4173/` in your browser.
2. **Direct File Open**: Open `index.html` directly in any modern browser.
3. **Deploy to Vercel**: Point Vercel to this repository/folder with no build command and output directory `.` (root).

---

## How to Use "Today's Date" to Test Overdue Cases

1. Submit and approve a borrow request (for example, `borrowDate = 2026-12-14`, `returnDate = 2026-12-16`).
2. Open the **Lab Desk** view (`#lab-desk`).
3. In the **Today's Date Setting** card at the top, pick a date after the request's return date (e.g., `2026-12-19` for 3 days late) and click **Set**.
4. Observe:
   - The header badge updates to `Today: 2026-12-19 Sim`.
   - The approved request row highlights in red in both **Lab Desk** and **My Requests**, displays `Overdue (3 days)`, and shows a live fine of `Rs. 30`.
5. Click **Mark as Returned** on that request. Its `returnedOn` date becomes `2026-12-19` and its fine is frozen at `Rs. 30`.
6. Click **Reset to real date** in Lab Desk. The header badge returns to the real local date, while the returned request keeps its frozen `Rs. 30` fine.
