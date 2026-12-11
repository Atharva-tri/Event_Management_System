# Eventova

Eventova is an event management app for organizations. Organizations can create events, customize a public event page and registration form, set free ticket capacities, publish the page, collect registrations, and manage participant data.

## Technology

- Node.js and Express provide a small server-side web app and route-based request handling.
- EJS renders event pages and management screens on the server, including the organizer's saved theme, page sections, and registration fields.
- MongoDB and Mongoose store organizations, events, ticket categories, and registrations as related documents. This fits the nested, customizable landing page and form data while keeping participant and ticket records independently searchable.
- express-session and connect-mongo keep organization login sessions in MongoDB.
- Nodemailer sends participant confirmation messages through an SMTP service such as Mailtrap.
- Cloudinary stores organization and event logos, banners, gallery images, and custom landing-page banners when configured.

## Run locally

Requirements: Node.js 18 or newer and a MongoDB instance.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and set `MONGO_URI` and a private `SESSION_SECRET`.
3. Optionally configure SMTP values to deliver registration emails and Cloudinary credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) for event images. To enable the separate platform-admin panel, set `PLATFORM_ADMIN_EMAIL` and `PLATFORM_ADMIN_PASSWORD_HASH` (a bcrypt hash); the panel is at `/admin/login`.
4. Start MongoDB, then run nodemon app.js
5. Open `http://localhost:3000` and create an organization account, or seed the sample organization and event by setting `SEED_DEMO=true` in `.env` and running `npm run seed:demo`.

The demo seed is disabled by default and refuses to run when `NODE_ENV=production`. It creates one organization and a published sample event, and leaves existing records intact. Demo credentials: `demo@eventflow.local` / `EventFlowDemo2026!`. Use them only in a local development database; change or remove the demo account before sharing a database. Configure a unique admin email and bcrypt password hash in `.env` for admin access. Never commit `.env`, plaintext passwords, or real credentials.

## Data model

```mermaid
erDiagram
    ORGANIZATION ||--o{ EVENT : owns
    ORGANIZATION ||--o{ REGISTRATION : receives
    EVENT ||--o{ TICKET_CATEGORY : offers
    EVENT ||--o{ REGISTRATION : collects
    TICKET_CATEGORY o|--o{ REGISTRATION : selected_for
    ORGANIZATION {
      ObjectId id PK
      string name
      string email
      string passwordHash
      boolean isActive
    }
    EVENT {
      ObjectId id PK
      ObjectId organization FK
      string slug UK
      string status
      date registrationStartDate
      date registrationEndDate
      number maxRegistrations
      number registrationsCount
      object landingPage
      array formFields
    }
    TICKET_CATEGORY {
      ObjectId id PK
      ObjectId event FK
      number quantity
      number registeredCount
    }
    REGISTRATION {
      ObjectId id PK
      string registrationId UK
      ObjectId event FK
      ObjectId organization FK
      ObjectId ticketCategory FK
      array responses
      string participantName
      string participantEmail
      string participantPhone
      date createdAt
    }
```

Organization ownership is checked on server-side event management routes. Public event pages are available only for published events whose organization is active. Registration reserves both event capacity and a ticket seat with conditional atomic updates before storing participant responses.

For the platform-admin account, generate a bcrypt hash without putting a plaintext password in `.env` (for example, run a short `bcryptjs.hash(password, 12)` script locally), then set that hash with `PLATFORM_ADMIN_EMAIL` and `PLATFORM_ADMIN_PASSWORD_HASH`. There is no built-in admin password.

## Implemented

- Organization signup, login, logout, and organization dashboard.
- Event creation/editing, landing page customization and preview, dynamic forms, and free ticket capacities with registration windows.
- Publish, unpublish, close, cancel, and delete controls; public event pages show ordered sections, ticket availability, and registration state.
- Public registration validates saved form rules, stores each response, assigns an ID, reserves capacity, shows a confirmation page, and sends email when SMTP is configured.
- Per-event registration counts, ticket breakdown, remaining seats, participant search and filters, full responses, and CSV export.
- Responsive layout adjustments, submit loading states on management forms, and 404/500 pages.
- Platform-admin login, organization activation controls, platform-wide event review and event takedown.
- Downloadable QR ticket, registrations-over-time chart, drag-and-drop landing-section reordering, a second landing template, dynamic file-upload fields, extra event images, and promotional video links.
- Participant file attachments are stored outside the public static directory and downloaded only after the owning organization is authenticated.

## Deployment preparation and assumptions

- Payments are not used; ticket categories are free, as required by the assignment.
- Email delivery requires SMTP credentials. When SMTP is not configured or delivery fails, the registration remains saved and the page still shows its confirmation ID.
- Registration-window dates are interpreted using the server's local date/time. A maximum registration limit of zero means category capacities alone control the event total.
- New event media is stored in Cloudinary when configured; existing local media remains served from disk. Private participant attachments stay on local disk and require persistent storage in production (or a private object-storage migration).
- Before deployment, provide a hosted MongoDB URI, a strong random `SESSION_SECRET`, SMTP credentials, and the platform-admin email/password hash. Set `NODE_ENV=production` and the deployment's `PORT` as appropriate.
- Run locally with `npm install` and `npm start`, then walk through signup, event creation, landing/form/ticket setup, publishing, public registration, management, admin review, and CSV/QR downloads.
- No live deployment or demo recording is included in this repository; add those links when submitting the assignment.
- Demo seed data can be created with `SEED_DEMO=true npm run seed:demo` (PowerShell: `$env:SEED_DEMO='true'; npm run seed:demo`). Turn the flag back off after seeding. This seed is for a disposable local development database only.

## Environment variables

See `.env.example` for the supported configuration.
Demo video Link : https://www.youtube.com/watch?v=Y_tw5m811D8
