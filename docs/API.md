# REST API Documentation

Base URL: `/api` (Protected routes require `Authorization: Bearer <accessToken>`).

## Health & Public
- `GET /api/health` — Database driver status and configured AI provider readiness.
- `GET /api/categories` — Active item categories.
- `GET /api/search?q=...` — Global search across public found items (and authorized user's lost items).
- `GET /api/dashboard/summary` — Authenticated user KPI counts.

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register `student` or `finder` account.
- `POST /api/auth/login` — Authenticate and receive JWT access + refresh tokens.
- `POST /api/auth/refresh` — Rotate refresh token and issue new access token.
- `POST /api/auth/logout` — Revoke active refresh session.
- `POST /api/auth/verify-email` — Verify email with token.
- `POST /api/auth/forgot-password` — Request password reset token.
- `POST /api/auth/reset-password` — Reset password using token.
- `GET /api/auth/me`, `PUT /api/auth/profile`, `PUT /api/auth/change-password`, `DELETE /api/auth/account`

## Lost & Found Reports
- `POST /api/lost` (multipart `images` up to 5) — Create draft or submit lost report + run AI pipeline.
- `GET /api/lost`, `GET /api/lost/:id`, `PUT /api/lost/:id`, `DELETE /api/lost/:id`
- `POST /api/found` (multipart `images` up to 5) — Submit found item + run AI pipeline.
- `GET /api/found`, `GET /api/found/:id` — Public/authenticated browsing with sensitive field redaction.
- `PUT /api/found/:id`, `DELETE /api/found/:id`

## Matching, Verification & Recovery
- `GET /api/matches`, `GET /api/matches/:id`, `POST /api/matches/:id/review`
- `POST /api/matches/manual` (`admin`, `super_admin`) — Manually link lost & found reports.
- `POST /api/matches/recalculate/:lostReportId` (`admin`, `super_admin`)
- `POST /api/verification/:matchId/start` — Generate verification questions.
- `GET /api/verification/:matchId/questions` — Fetch questions (expected answers stripped for non-admins).
- `POST /api/verification/:matchId/answers` — Submit claimant verification answers (capped attempts).
- `POST /api/verification/:matchId/admin-decision` (`admin`, `super_admin`) — Approve or reject claim.
- `POST /api/recovery`, `GET /api/recovery`, `GET /api/recovery/:id`
- `PUT /api/recovery/:id/status` — Validated state transition (`CLOSED`, `HANDOVER_PENDING`, etc.).
- `POST /api/recovery/:id/confirm` — Dual-party handover confirmation (`RECOVERED` once both confirm).
- `POST /api/recovery/:id/messages`, `POST /api/recovery/:id/dispute`

## Notifications & Admin
- `GET /api/notifications`, `PUT /api/notifications/:id/read`, `PUT /api/notifications/read-all`
- `GET /api/notifications/preferences`, `PUT /api/notifications/preferences`
- `GET /api/admin/dashboard`, `GET /api/admin/users`, `PUT /api/admin/users/:id/status`
- `PUT /api/admin/users/:id/role` (`super_admin`)
- `GET /api/admin/reports`, `PUT /api/admin/reports/:type/:id/flag`
- `GET /api/admin/agents`, `GET /api/admin/analytics`, `GET /api/admin/audit-logs`
- `GET /api/admin/disputes`, `PUT /api/admin/disputes/:id`, `POST /api/admin/categories`
- `GET /api/admin/settings`, `PUT /api/admin/settings/:key` (`super_admin`)
