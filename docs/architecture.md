# Architecture

## Components

- **Web client** (`web/`): the marketing site, the customer app and the Super Admin console. It is only a view onto the cloud data and stores nothing on the device.
- **API** (`server/src/app.ts`): Express. Every customer route runs `requireUser`, which authenticates the session, loads the tenant and role, and rejects suspended workspaces. After that, each route checks its permission and its resource scope.
- **Worker** (`server/src/worker.ts`): drains the Postgres job queue (`jobs` table, `FOR UPDATE SKIP LOCKED`). Several workers can run safely side by side.
- **Meta client** (`server/src/meta/client.ts`): one interface with two implementations, Graph API and simulator.
- **Realtime** (`server/src/lib/realtime.ts`): Server-Sent Events. Each event is checked again against the receiving user's scope and masked for that user before it is sent.
- **Storage** (`server/src/lib/storage.ts`): private object storage, with a local driver today and the same interface for S3 or R2. Files are reachable only through short-lived HMAC-signed URLs.

## Tenancy and authorization

- Every customer-owned row has a `tenant_id`. The tenant always comes from the server-side session and never from request input.
- `leadScope()` and `pageScope()` in `lib/actor.ts` build the SQL filter for each actor:
  - Customer Admins see the whole tenant.
  - Employees see only their `employee_pages`. Depending on `security_settings.employee_lead_scope`, they can be further limited to their `employee_leads`.
- A resource that belongs to another tenant returns **404**. A resource that belongs to the same tenant but sits outside the employee's scope returns **403**.
- Employee permissions are **deny-by-default** rows in `employee_permissions`. `manage_employees`, `billing` and `security_admin` are stripped even if they are stored.

## Privacy masking

`lib/masking.ts` combines the workspace's privacy settings with the employee's own permissions, and both must allow a field before it is shown. Masking happens before the response is serialised, so names, photos, phone numbers, emails, PSIDs and Page identity never reach an employee's browser unmasked.

The same function is used for:

- List and detail endpoints
- Search (name search is disabled when names are masked)
- Exports
- Logs
- Campaign recipients
- Realtime events

## Messaging

- **Inbox replies** send as `RESPONSE` inside the 24-hour window. From 24 hours to 7 days they can only go out with the `HUMAN_AGENT` tag, after an explicit human confirmation. After 7 days, only a Utility template can be sent.
- **Campaigns** follow create → (optional approval) → scheduled → sending → completed or failed.
  - When a campaign launches, the audience is resolved within the creator's scope, the quota is checked, recipients are created, and one job per recipient is queued, spread out at `SEND_RATE_PER_SECOND`.
  - Each send reserves one message from the shared workspace quota atomically. The message is refunded if Meta rejects it.
  - Errors are stored exactly as Meta returned them. Transient Meta codes are retried with backoff.
- **Templates** are Page-owned on Meta, so a template is stored once per Page. A campaign needs an approved copy on every Page it sends from. Validation in `lib/templateValidation.ts` is authoritative on the server and checks:
  - Positional placeholders only
  - Sequence and order of placeholders
  - No leading or trailing placeholder
  - Placeholder density
  - Example values
  - Promotional wording

## Webhooks

`POST /api/webhooks/meta` verifies `X-Hub-Signature-256` against the raw body, acknowledges immediately and then processes the event. Each messaging event is keyed (by mid, watermark or template event) in `webhook_events`, so Meta's retries are processed only once. Template status updates change `templates.meta_status`.

## Billing

Customers pay manually (bank transfer or USDT TRC20) and upload a receipt, which creates a pending `payments` row. When a Super Admin approves it, `activateSubscription()` runs. That function does not depend on the payment provider: a future payment-gateway webhook can call it directly. Approval also resets the quota and credits the referrer from `referral_bonus_table`.

## Audit

`audit_logs` is append-only, enforced by a database trigger. It records:

- Logins and failed logins
- Password and email changes
- Employee invites, permission and Page changes, deactivation and removal
- Page connect and disconnect
- Campaign lifecycle events
- Privacy setting changes
- Exports
- Payments
- Every Super Admin action
