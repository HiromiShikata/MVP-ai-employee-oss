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

## Deploying to Cloudflare

Deployment runs only from the `Deploy Cloudflare` workflow (`.github/workflows/deploy-cloudflare.yml`), started by hand with `workflow_dispatch`. Merging to `main` does not deploy.

1. Start the workflow and enter `staging` or `production` in the `environment` input. The input has no default. An empty or unknown value stops the run before anything changes.
2. `scripts/deployCloudflare.ts` checks the environment first. It stops, changing nothing, when a required GitHub secret is blank, when `wrangler.jsonc` has no block for that environment, or when that block still holds `NOT_PROVISIONED` (a Cloudflare resource that does not exist yet), or when that block lacks the employee runner bindings (the `EmployeeRunner` and `TaskContainer` Durable Objects, their `exports`, and the `TaskContainer` container).
3. Otherwise it runs, in order: `npm run build`, then `wrangler d1 migrations apply DB --remote` for the environment's database, then `wrangler deploy` for its Worker. A failed step stops the run, so a failed migration never deploys the Worker.

`wrangler.jsonc` declares each environment under `env`, with its own Worker name, D1 database, and R2 bucket, so `staging` and `production` never share data. Wrangler does not inherit bindings into an environment. Every binding, including any Durable Object or Container binding added later, must therefore be declared in both `staging` and `production`.

Before the first deploy of an environment, create its D1 database and R2 bucket, then replace `NOT_PROVISIONED` in that environment's `database_id` and `APP_ORIGIN` with the real values.

Secrets used by the workflow, stored as GitHub repository secrets with these names:

- `CLOUDFLARE_API_TOKEN`: an API token allowed to deploy Workers and to apply migrations to D1 in the account.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.

Runtime secrets are not stored in GitHub. Set them on the Worker of each environment with `npx wrangler secret put <NAME> --env <staging|production>`, for example `TWO_FACTOR_SECRET_KEY` (see Running locally for the list).

## Cloud AI employee runner

Each AI employee runs in its own Durable Object (`EmployeeRunner`). Each task runs in its own Cloudflare Containers instance (`TaskContainer`), which is started with `enableInternet: false` and receives no environment variables, so a command the AI runs cannot reach the internet or read a key (https://developers.cloudflare.com/containers/platform-details/outbound-traffic/). The Worker's every-minute cron wakes each employee that still has unfinished work.

Cloud deployment needs the Workers Paid plan, because Containers are billed under it (https://developers.cloudflare.com/containers/pricing/). Set these before release. Values are never stored in the repository.

- Variable `EMPLOYEE_AI_PROVIDER`: `openai` or `anthropic`. The `scripted` and `codex` providers work only when `ENVIRONMENT` is `local`.
- Variable `RUNNER_PRICES_JSON`: the public prices of the models used.
- Variable `RUNNER_PIPELINES_JSON`: the work procedure of each task type.
- Secret `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`, matching `EMPLOYEE_AI_PROVIDER`, with `wrangler secret put`.

Local check of the runner, with `wrangler dev` and the local Docker container:

```sh
npm run db:migrate:local
npm run build
SEED_PASSWORD='<8 characters or more>' SEED_OWNER_EMAIL='<Owner email address>' SEED_SUPER_ADMIN_EMAIL='<SuperAdmin email address>' npm run seed:local
SEED_PASSWORD='<the same password>' node scripts/employeeRunnerLocalCheck.ts
```

The check sends work to two employees, stops the server while both are inside a step, restarts it, and confirms that each task continues after a finished step, that one employee never runs two tasks at once, that the next task starts within one minute, and that the task container has no internet access and no key. It uses the `scripted` provider, which calls no paid API.

## Screens

| Screen                              | URL                                                           | Required scope            | Status                               |
| ----------------------------------- | ------------------------------------------------------------- | ------------------------- | ------------------------------------ |
| Login                               | `/login`                                                      | Everyone                  | Implemented                          |
| Password reset                      | `/password-reset`                                             | Everyone                  | Implemented                          |
| Accept invitation                   | `/invitations/{number}`                                       | Invitee                   | Implemented                          |
| Employee list                       | `/employees`                                                  | View work                 | Implemented                          |
| Recruitment                         | `/employees/new`                                              | Recruitment and contracts | Implemented                          |
| One employee                        | `/employees/{number}`                                         | View work                 | Implemented                          |
| Assigned work                       | `/employees/{number}/instruction`                             | Manage AI employees       | Implemented                          |
| Employee account                    | `/employees/{number}/accounts`                                | Manage AI employees       | Not implemented                      |
| Task list                           | `/tasks`                                                      | View work                 | Implemented                          |
| One task                            | `/tasks/{number}`                                             | View work                 | Implemented                          |
| Conversation                        | `/chats/{number}`                                             | View work                 | Implemented (empty state)            |
| Consultation list                   | `/consultations`                                              | Request work              | Implemented                          |
| Consultation                        | `/consultations/{number}`                                     | Request work              | Implemented                          |
| Contracts and billing               | `/contracts`                                                  | Recruitment and contracts | Implemented                          |
| Users                               | `/users`                                                      | Users and roles           | Implemented                          |
| Invitations and import              | `/users/invite`, `/users/import`                              | Users and roles           | Implemented (import not implemented) |
| Roles                               | `/roles`                                                      | Users and roles           | Implemented                          |
| Departments and import              | `/organizations`, `/organizations/import`                     | Manage departments        | Implemented                          |
| Company settings                    | `/settings`                                                   | Company settings          | Implemented                          |
| Audit log                           | `/audit-logs`                                                 | Audit log                 | Implemented                          |
| Own settings                        | `/profile`                                                    | Everyone                  | Implemented                          |
| Notifications                       | `/notifications`                                              | Everyone                  | Implemented                          |
| Operator consultations              | `/operator/consultations`, `/operator/consultations/{number}` | SuperAdmin                | Implemented                          |
| Operator companies                  | `/operator/tenants`                                           | SuperAdmin                | Implemented                          |
| Operator roles and monthly salaries | `/operator/occupations`                                       | SuperAdmin                | Implemented                          |
| Operator costs                      | `/operator/costs`                                             | SuperAdmin                | Implemented                          |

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
