# EventFlow

EventFlow is an event management app for organizations. Organizations can create events, customize a public event page and registration form, set free ticket capacities, publish the page, collect registrations, and manage participant data.

## Technology

- **Node.js and Express** provide a small server-side web app and route-based request handling.
- **EJS** renders event pages and management screens on the server, including the organizer's saved theme, page sections, and registration fields.
- **MongoDB and Mongoose** store organizations, events, ticket categories, and registrations as related documents. This fits the nested, customizable landing page and form data while keeping participant and ticket records independently searchable.
- **express-session and connect-mongo** keep organization login sessions in MongoDB.
- **Nodemailer** sends participant confirmation messages through an SMTP service such as Mailtrap.

## Run locally

Requirements: Node.js 18 or newer and a MongoDB instance.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and set `MONGO_URI` and a private `SESSION_SECRET`.
3. Optionally configure SMTP values to deliver registration emails.
4. Start MongoDB, then run `npm run dev` (or `npm start`).
5. Open `http://localhost:3000` and create an organization account.

The app creates organization and event records through the UI. No demo account or seed data is included. Never commit `.env` or real credentials.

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

## Implemented

- Organization signup, login, logout, and organization dashboard.
- Event creation/editing, landing page customization and preview, dynamic forms, and free ticket capacities with registration windows.
- Publish, unpublish, close, cancel, and delete controls; public event pages show ordered sections, ticket availability, and registration state.
- Public registration validates saved form rules, stores each response, assigns an ID, reserves capacity, shows a confirmation page, and sends email when SMTP is configured.
- Per-event registration counts, ticket breakdown, remaining seats, participant search and filters, full responses, and CSV export.
- Responsive layout adjustments, submit loading states on management forms, and 404/500 pages.

## Skipped and assumptions

- The optional QR ticket, second landing template beyond the existing templates, drag-and-drop section ordering, registration chart, platform admin panel, and file-upload form fields are not added as part of this phase.
- Payments are not used; ticket categories are free, as required by the assignment.
- Email delivery requires SMTP credentials. When SMTP is not configured or delivery fails, the registration remains saved and the page still shows its confirmation ID.
- Registration-window dates are interpreted using the server's local date/time. A maximum registration limit of zero means category capacities alone control the event total.
- No seeded test organization credentials are provided; sign up to create an account.

## Environment variables

See `.env.example` for the supported configuration. Keep real secrets in `.env`, which is ignored by Git.
