# ai-employee-mvp

An MVP for AI employees.

## Running locally

```sh
npm ci
npm run db:migrate:local
SEED_PASSWORD='<8 characters or more>' SEED_OWNER_EMAIL='<Owner email address>' SEED_SUPER_ADMIN_EMAIL='<SuperAdmin email address>' npm run seed:local
npm run start:local
```

The environment variables are `SEED_PASSWORD`, `SEED_OWNER_EMAIL`, `SEED_SUPER_ADMIN_EMAIL`, `APP_ORIGIN`, `AWS_SES_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `MAIL_FROM`, `OPERATOR_EMAIL`, and `TWO_FACTOR_SECRET_KEY`. `TWO_FACTOR_SECRET_KEY` is a Base64-encoded 32-byte key used to encrypt the two-factor authentication secret and is not stored in the repository. For local execution, put the output of `TWO_FACTOR_SECRET_KEY=$(openssl rand -base64 32)` in `.dev.vars`. In production, configure it before release with `wrangler secret put TWO_FACTOR_SECRET_KEY`. Local execution uses Wrangler's local D1 and R2 emulation.

## Screens

| Screen | URL | Required scope | Status |
| --- | --- | --- | --- |
| Login | `/login` | Everyone | Implemented |
| Password reset | `/password-reset` | Everyone | Implemented |
| Accept invitation | `/invitations/{number}` | Invitee | Implemented |
| Employee list | `/employees` | View work | Implemented |
| Recruitment | `/employees/new` | Recruitment and contracts | Implemented |
| One employee | `/employees/{number}` | View work | Implemented |
| Assigned work | `/employees/{number}/instruction` | Manage AI employees | Implemented |
| Employee account | `/employees/{number}/accounts` | Manage AI employees | Not implemented |
| Task list | `/tasks` | View work | Implemented |
| One task | `/tasks/{number}` | View work | Implemented |
| Conversation | `/chats/{number}` | View work | Implemented (empty state) |
| Consultation list | `/consultations` | Request work | Implemented |
| Consultation | `/consultations/{number}` | Request work | Implemented |
| Contracts and billing | `/contracts` | Recruitment and contracts | Implemented |
| Users | `/users` | Users and roles | Implemented |
| Invitations and import | `/users/invite`, `/users/import` | Users and roles | Implemented (import not implemented) |
| Roles | `/roles` | Users and roles | Implemented |
| Departments and import | `/organizations`, `/organizations/import` | Manage departments | Implemented |
| Company settings | `/settings` | Company settings | Implemented |
| Audit log | `/audit-logs` | Audit log | Implemented |
| Own settings | `/profile` | Everyone | Implemented |
| Notifications | `/notifications` | Everyone | Implemented |
| Operator consultations | `/operator/consultations`, `/operator/consultations/{number}` | SuperAdmin | Implemented |
| Operator companies | `/operator/tenants` | SuperAdmin | Implemented |
| Operator roles and monthly salaries | `/operator/occupations` | SuperAdmin | Implemented |
| Operator costs | `/operator/costs` | SuperAdmin | Implemented |

This repository has no public Storybook hosting. A pull request that changes screen display includes screenshots of the actual screen at PC and smartphone widths in its body instead of Storybook story URLs.

## Verification

```sh
npm run typecheck
npm run lint
npx vitest run
npm run build-storybook
```

## Operator screen behavior

- The operator consultation detail displays the consultation reason and the author of each message (AI employee or operator). The operator can send messages, decide a policy, or create a multiple-choice question for the customer.
- The operator cost screen displays each company's AI usage amount and the monthly limit of 72,000 yen configured only for companies eligible for the benefit, read-only. The limit for companies not eligible for the benefit is displayed as `—`.
- The operator company screen allows a benefit start month to be selected for each company and a benefit to be granted. When the number of eligible companies reaches 10, the server's 409 response is displayed on the screen.
