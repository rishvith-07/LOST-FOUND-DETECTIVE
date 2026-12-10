# Lost & Found Detective

**AI-Powered Intelligent Lost & Found Management Platform with Multi-Agent Orchestration**

Lost & Found Detective is a full-stack web application designed for colleges, universities, campuses, conferences, and public venues. It automates item intake, multimodal image understanding, weighted lost-and-found matching, hidden-attribute ownership verification, notifications, secure handover coordination, and administrative governance.

---

## Key Capabilities

- **4-Role RBAC (`student`, `finder`, `admin`, `super_admin`)**: Enforced on every backend endpoint via JWT authentication, bcrypt password hashing, and rotating refresh tokens. Public registration is restricted to `student` and `finder`.
- **Lost & Found Reporting**: Draft saving, withdrawals, multi-image uploads (JPEG/PNG/WEBP validated by magic bytes and `sharp`), anonymous custody option, and automated redaction of serial numbers/IDs/private marks from public views.
- **Configurable AI Providers + Honest Fallbacks**: Supports Google Gemini (`GEMINI_API_KEY`) and OpenAI (`OPENAI_API_KEY`) for vision analysis, embeddings, and reasoning. When no API key is configured or a provider fails, `FallbackAIProvider` extracts deterministic pixel color/dimension statistics and TF-IDF vectors while explicitly setting `aiProcessed: false` and `fallbackUsed: true`.
- **7-Factor Weighted Matching Engine**: Scores candidate pairs across Image Similarity (30%), Description (20%), Category (15%), Color (10%), Location Proximity (10%), Date Timeline (10%), and Brand/Features (5%) — configurable via `system_settings`.
- **7 Specialized AI Agents + Central Orchestrator**: `ImageAnalysisAgent`, `LostItemAnalysisAgent`, `FoundItemAnalysisAgent`, `MatchingAgent`, `OwnershipVerificationAgent`, `NotificationAgent`, and `RecoveryCoordinationAgent` coordinated by `AgentOrchestrator` with idempotency, retries, execution telemetry (`agent_executions`), and human-in-the-loop escalation.
- **Zero-Leak Ownership Verification**: Questions are generated from undisclosed attributes (`additional_observations`, `distinctive_features`), expected answers are never exposed to claimants, attempts are capped (default 3), and uncertain responses escalate to Admin review.
- **Dual-Confirmed Recovery Lifecycle**: Enforces backend state transitions through `VERIFICATION_APPROVED`, `HANDOVER_PENDING`, `RECOVERED` (requires both claimant and finder confirmation), and `CLOSED`, with in-app messaging, disputes, and full audit logs.

---

## Local Setup

1. **Install dependencies** (Node.js 20+ recommended):
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and set secrets/keys as needed.
   > **Zero-config local mode**: If `DATABASE_URL` is blank, the backend automatically runs PostgreSQL locally via `@electric-sql/pglite` (`server/data/pgdata`) using the exact same SQL migrations. If `SUPABASE_URL` is blank, images are stored securely in `server/uploads/`.

3. **Run migrations & seed demo data**:
   ```bash
   npm run seed:demo
   ```
   (Use `npm run reset:demo` in local development to wipe and re-seed the full 49-report demo dataset cleanly.)
   Seeded development accounts (password: `Detective@2026!`):
   - `student@campus.edu` (`student`)
   - `finder@campus.edu` (`finder`)
   - `admin@campus.edu` (`admin`)
   - `superadmin@campus.edu` (`super_admin`)

4. **Start development servers** (Express API on `:5000` + Vite React on `:5173`):
   ```bash
   npm run dev
   ```

5. **Run tests & production builds**:
   ```bash
   npm test
   npm run typecheck
   npm run build
   ```

---

## Documentation
- [Architecture & Multi-Agent System](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Supabase & Vercel Deployment Guide](docs/DEPLOYMENT.md)
