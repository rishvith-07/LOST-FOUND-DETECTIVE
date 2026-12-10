# Architecture & Multi-Agent Design

## 1. Repository Structure
- `client/` — React 19 + TypeScript + Vite + Tailwind CSS v4 frontend.
- `server/` — Node.js + Express + TypeScript backend, matching engine, AI providers, and multi-agent orchestrator.
- `supabase/migrations/` — Normalized PostgreSQL schema (`001_initial_schema.sql`), Supabase RLS (`002_rls_policies.sql`), seed data (`003_seed_data.sql`), and optional `pgvector` extension migration (`004_pgvector_supabase.sql`).
- `api/index.ts` & `vercel.json` — Vercel serverless API handler and SPA rewrite configuration.

## 2. Database Schema (22 Core Tables + Supporting Tables)
Core tables defined in `supabase/migrations/001_initial_schema.sql`:
1. `roles`, 2. `users`, 3. `profiles` (plus `user_tokens` for rotating refresh, email verification, and password reset tokens)
4. `categories`, 5. `lost_reports`, 6. `found_reports`
7. `item_images`, 8. `image_analysis`, 9. `item_embeddings`
10. `potential_matches`, 11. `match_scores`
12. `verification_questions`, 13. `verification_answers`
14. `recovery_requests`, 15. `recovery_history` (plus `recovery_messages` for secure coordination)
16. `notifications`, 17. `notification_preferences`
18. `agent_executions`, 19. `workflow_events`
20. `audit_logs`, 21. `disputes`, 22. `system_settings`

## 3. Multi-Agent Workflow (`server/src/agents/`)
`AgentOrchestrator` (`server/src/agents/orchestrator.ts`) coordinates bounded, schema-validated agents (`BaseAgent`):
1. **`ImageAnalysisAgent`**: Validates image pixels/color via `sharp`, invokes configured vision AI (`GeminiAIProvider` / `OpenAIProvider` / `FallbackAIProvider`), stores structured attributes in `image_analysis` and visual vector in `item_embeddings`.
2. **`LostItemAnalysisAgent`** / **`FoundItemAnalysisAgent`**: Normalizes item descriptions (excluding private `additional_observations` from public text embeddings) and stores text vectors.
3. **`MatchingAgent`**: Evaluates lost-vs-found candidates using `matchingEngine.ts`, upserts `potential_matches` and `match_scores`.
4. **`OwnershipVerificationAgent`**: Generates hidden-attribute questions (`OwnershipVerificationQuestionAgent`) and scores claimant responses (`OwnershipVerificationEvalAgent`), escalating uncertain/inconsistent answers to `ADMIN_REVIEW_REQUIRED`.
5. **`NotificationAgent`**: Deduplicates and dispatches in-app and optional SMTP email notifications.
6. **`RecoveryCoordinationAgent`**: Validates recovery state transitions and logs `recovery_history`.

Every agent run is logged to `agent_executions` with `provider_used`, `fallback_used`, `duration_ms`, and `attempt_count`, with sensitive fields stripped from logs.
