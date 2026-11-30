# ReliefRoute — Disaster Relief & Emergency Resource Routing System

> A full-stack Node.js + MySQL application for managing disaster relief supplies, routing emergency resources to affected locations, and tracking dispatches through a role-based portal.  
> **No ORM.** All database access uses raw SQL queries via `mysql2/promise` against a connection pool.

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Database Schema](#database-schema)
- [API Reference](#api-reference)
- [Frontend Pages](#frontend-pages)
- [Installation & Setup](#installation--setup)
- [Demo Credentials](#demo-credentials)
- [Roles & Permissions](#roles--permissions)
- [ACID Transactions](#acid-transactions)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

ReliefRoute is a day-by-day built Disaster Relief and Emergency Resource Routing System. It enables administrators, volunteers, and donors to:

- Track relief inventory (rice, water, medicine, etc.) across warehouses and field camps
- Submit, approve, and route relief requests to beneficiaries in disaster-affected locations
- Manage donations from pledge to received inventory
- Dispatch resources to volunteers with full ACID transaction guarantees
- View analytical reports on supply vs. demand by category
- Maintain an immutable audit log of every routing and fulfillment action

The system is built with **Express.js** on the backend, **Vanilla HTML/CSS/JS** on the frontend, and **MySQL 8.x** as the database — with no ORM anywhere in the stack.

---

## Features

| Capability | Description |
|---|---|
| **User authentication** | Register & login with scrypt password hashing; JWT-style signed tokens; role-based access control |
| **Inventory management** | Add, view, and delete resources; low-stock alerts via MySQL view (`quantity < 20`) |
| **Relief requests** | Submit requests with priority; approve/reject; filter by priority and status |
| **Resource dispatches** | Create dispatches in ACID transactions; deduct stock atomically |
| **Emergency routing engine** | Dispatch approved requests to volunteers with `FOR UPDATE` row locking and insufficient-stock protection |
| **Volunteer portal** | Volunteers view assigned deliveries and mark them as fulfilled |
| **Donations** | Donors pledge supplies; admins mark donations received, which auto-top-ups inventory via a MySQL trigger |
| **Analytics** | Stored procedure `GetCategorySummary()` returns supply vs. demand per category |
| **Audit logging** | `routing_logs` table records every dispatch and fulfillment action |
| **Dashboard** | Real-time aggregate metrics and live audit log feed |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (CommonJS) |
| Web framework | Express.js 5.x |
| Database | MySQL 8.x |
| DB driver | `mysql2/promise` (raw SQL, no ORM) |
| Config | `dotenv` |
| CORS | `cors` |
| Password hashing | Node `crypto` (scrypt) |
| Token signing | Node `crypto` (HMAC-SHA256, base64url) |
| Frontend | Vanilla HTML5, CSS3, JavaScript (Fetch API) |
| Styling | Custom CSS (responsive, CSS variables) |

---

## Project Structure

```
disaster-relief-system/
├── server.js                # Express app entry point; mounts all API routes
├── db.js                    # MySQL connection pool (mysql2/promise)
├── auth.js                  # Token issue/verify, authenticate, requireAdmin middleware
├── package.json             # Dependencies and npm scripts
├── .env.example             # Environment variable template
├── .gitignore               # Ignores node_modules/ and .env
├── README.md                # This file
│
├── schema_part1.sql         # Users, categories, resources (+ seed data)
├── schema_part2.sql         # Relief requests, resource dispatches (+ seed data)
├── schema_part3_A.sql       # Donations, after_donation_received trigger, low_stock_alerts view
└── schema_part3_B.sql       # quantity_needed column, routing_logs, GetCategorySummary() procedure
│
├── routes/
│   ├── requests.js          # /api/requests, /api/requests/search, /api/dashboard/stats
│   ├── dispatches.js        # /api/dispatches (transactional)
│   ├── donations.js         # /api/donations (+ /:id/receive trigger)
│   └── routing.js           # /api/routing/* (dispatch, volunteer, fulfill, reports)
│
└── public/                  # Static frontend (served by Express)
    ├── app.js               # Vanilla JS frontend logic (all pages)
    ├── styles.css           # Shared styles
    ├── index.html           # Home / login / register
    ├── resources.html       # Inventory + low-stock banner
    ├── requests.html        # Relief requests + approve + filters
    ├── routing.html         # Admin Emergency Routing Command Center
    ├── volunteer.html       # Volunteer Delivery Portal
    ├── dashboard.html       # Metrics + category report + audit logs
    └── donate.html          # Donation pledge + admin mark received
```

---

## Database Schema

The schema is delivered in four cumulative SQL files. Run them in order:

### Part 1 — `schema_part1.sql`
Core tables and seed data:

| Table | Key Columns |
|---|---|
| `users` | id, name, email (unique), password (scrypt), role `admin\|volunteer\|donor`, created_at |
| `categories` | id, name, description |
| `resources` | id, category_id (FK), name, quantity, status `available\|reserved\|dispatched`, location, created_at |

**Seed data:** 3 users (admin@relief.org, volunteer@relief.org, donor@relief.org), 3 categories (Rice, Water, Medicine), 5 resources.

### Part 2 — `schema_part2.sql`
Request and dispatch lifecycle:

| Table | Key Columns |
|---|---|
| `relief_requests` | id, requested_by_user_id (FK→users), category_id (FK→categories), location, status `pending\|approved\|dispatched\|fulfilled`, priority `low\|medium\|high`, created_at, quantity_needed |
| `resource_dispatches` | id, request_id (FK), resource_id (FK), volunteer_id (FK→users), dispatch_date |

**Seed data:** 4 relief requests, 2 dispatches.

### Part 3A — `schema_part3_A.sql` (Member A)
Donations and inventory automation:

| Object | Description |
|---|---|
| `donations` | donor_id (FK), category_id (FK), item_name, quantity, status `pledged\|received`, donated_at |
| Trigger `after_donation_received` | Fires on `pledged → received`; merges into existing resource row or inserts a new available one |
| View `low_stock_alerts` | Resources with `quantity < 20` |

**Seed data:** 4 donations (2 pledged, 2 received via trigger).

### Part 3B — `schema_part3_B.sql` (Member B)
Emergency routing engine:

| Object | Description |
|---|---|
| `relief_requests.quantity_needed` | INT DEFAULT 10 — units required per request |
| `routing_logs` | id, dispatch_id (FK→resource_dispatches, nullable), action_note, logged_at |
| Procedure `GetCategorySummary()` | Per-category: name, total available quantity, total pending request quantity |

**Seed data:** 4 routing log entries.

---

## API Reference

All endpoints are mounted under `/api`. Responses are JSON. Errors return `{ message, status }`.

### Authentication

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| POST | `/api/auth/register` | Create account (role: volunteer\|donor) | None |
| POST | `/api/auth/login` | Login; returns user + token | None |

### Categories

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/categories` | List all categories | None |

### Resources

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/resources` | List all resources (joined with categories) | None |
| GET | `/api/resources/low-stock` | Items with quantity < 20 (via MySQL view) | None |
| POST | `/api/resources` | Add a new resource | None |
| DELETE | `/api/resources/:id` | Delete a resource (409 if referenced by dispatch) | None |

### Users

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/users` | List users (id, name, email, role; passwords excluded) | None |

### Relief Requests

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/requests` | All requests joined with user + category names | None |
| POST | `/api/requests` | Create a new relief request (status defaults to `pending`) | None |
| PUT | `/api/requests/:id/approve` | Approve a pending request (admin only) | Bearer token + admin |
| GET | `/api/requests/search` | Filter by `?priority=` and/or `?status=` | None |

### Dispatches

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/dispatches` | All dispatches joined with request/resource/volunteer names | None |
| POST | `/api/dispatches` | Create dispatch in ACIC transaction (marks request + resource as dispatched) | None |

### Donations

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/donations` | All donations joined with donor + category | None |
| POST | `/api/donations` | Pledge a new donation (status `pledged`) | None |
| PUT | `/api/donations/:id/receive` | Mark pledged as received (fires MySQL trigger to update inventory) | None |

### Emergency Routing (`/api/routing`)

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| POST | `/api/routing/dispatch` | ACID transaction: lock stock (`FOR UPDATE`), check qty, deduct, insert dispatch, mark request dispatched, write audit log | None |
| GET | `/api/routing/volunteer/:volunteerId` | Deliveries assigned to a volunteer (location, priority, item, status) | None |
| PUT | `/api/routing/fulfill/:dispatchId` | Transaction: mark linked request `fulfilled`, insert completion log | None |
| GET | `/api/routing/reports` | `CALL GetCategorySummary()` + recent `routing_logs` (last 20) | None |

### Dashboard

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/dashboard/stats` | total_requests, total_resources, total_dispatched | None |

---

## Frontend Pages

| Page | URL | Audience | Purpose |
|---|---|---|---|
| Home | `index.html` | Guest / All | Landing page, login, register |
| Inventory | `resources.html` | All | View resources, add resources, low-stock banner |
| Requests | `requests.html` | Admin, Volunteer | Submit requests, approve pending, filter by priority/status |
| Routing | `routing.html` | Admin | Emergency Routing Command Center — dispatch approved requests to volunteers |
| Volunteer Portal | `volunteer.html` | Volunteer | View assigned deliveries, mark as fulfilled |
| Dashboard | `dashboard.html` | Admin | Key metrics, category supply vs. demand report, live audit logs |
| Donate | `donate.html` | Admin, Donor | Pledge donations, mark received (admin) |

Navigation links use `data-roles` attributes for role-based visibility (handled by `renderNav()` in `app.js`).

---

## Installation & Setup

### Prerequisites

- Node.js 18+
- MySQL 8.x
- npm

### 1. Clone and install dependencies

```bash
git clone https://github.com/kawsaruddinpatoary/disaster-relief-system
cd disaster-relief-system
npm install
```

### 2. Configure environment

Copy the example environment file and adjust credentials:

```bash
cp .env.example .env
```

Edit `.env`:

```ini
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=disaster_relief
DB_CONNECTION_LIMIT=10
PORT=3000
AUTH_SECRET=your_random_secret_32_bytes_hex
```

### 3. Initialize the database

Run the schema files in order against your MySQL server:

```bash
mysql -u root -p < schema_part1.sql
mysql -u root -p < schema_part2.sql
mysql -u root -p < schema_part3_A.sql
mysql -u root -p < schema_part3_B.sql
```

> Note: `schema_part3_B.sql` uses a prepared-statement guard to add `quantity_needed` only if the column does not already exist (MySQL 8.0 does not support `ADD COLUMN IF NOT EXISTS`).

### 4. Start the server

```bash
# Production
npm start

# Development (auto-reload)
npm run dev
```

The API will be available at `http://localhost:3000`. Open `http://localhost:3000/index.html` in your browser.

---

## Demo Credentials

Seeded in `schema_part1.sql` (passwords are scrypt-hashed):

| Role | Email | Password |
|---|---|---|
| Admin | admin@relief.org | admin123 |
| Volunteer | volunteer@relief.org | volunteer123 |
| Donor | donor@relief.org | donor123 |

---

## Roles & Permissions

| Role | Can |
|---|---|
| **Guest** | View home, register, login, view resources/requests/dispatches |
| **Donor** | All guest actions + pledge donations |
| **Volunteer** | All guest actions + submit/approve requests, view assigned deliveries, mark fulfilled |
| **Admin** | All actions + approve requests, manage inventory, mark donations received, access routing command center and dashboard |

Admin-only routes are protected by `authenticate` + `requireAdmin` middleware in `auth.js`.

---
## Copywright
Developed by:
- [Kawsar Uddin Patoary](https://github.com/kawsaruddinpatoary)
- [Monisha Das](https://github.com/monishadass)

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Commit your changes (`git commit -m "feat: your feature"`)
4. Push to the branch (`git push origin feature/your-feature`)
5. Open a Pull Request

Please follow the existing code style: raw SQL via `mysql2/promise`, parameterized queries (`?` placeholders), and consistent error handling with `next(err)`.

---

## License

ISC License. See `package.json` for details.

---

## Disclaimer

This is a demonstration/development project for educational purposes. For production disaster-relief deployments, additional security measures (HTTPS, rate limiting, input sanitization, proper secret management, backup strategies, and access auditing) should be implemented.