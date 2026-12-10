-- ==============================================================================
-- Lost & Found Detective — Initial PostgreSQL Schema (22 Core Tables + Auth Tokens)
-- Compatible with Supabase PostgreSQL and local PGlite PostgreSQL
-- ==============================================================================

-- Uses built-in PostgreSQL 13+ gen_random_uuid() without requiring external extensions

-- 1. roles
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(50) NOT NULL UNIQUE CHECK (name IN ('student', 'finder', 'admin', 'super_admin')),
  display_name VARCHAR(100) NOT NULL,
  description TEXT,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(id),
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  suspension_reason TEXT,
  last_login_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);

-- 3. profiles
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(30),
  organization VARCHAR(200) NOT NULL,
  department VARCHAR(150),
  avatar_url TEXT,
  bio TEXT,
  preferred_contact_method VARCHAR(30) NOT NULL DEFAULT 'in_app' CHECK (preferred_contact_method IN ('in_app', 'email', 'phone')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auth session/verification/reset tokens
CREATE TABLE IF NOT EXISTS user_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_type VARCHAR(30) NOT NULL CHECK (token_type IN ('refresh', 'email_verify', 'password_reset')),
  token_hash VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_tokens_hash ON user_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_user_tokens_user_type ON user_tokens(user_id, token_type);

-- 4. categories
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL UNIQUE,
  slug VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  icon VARCHAR(50) DEFAULT 'Package',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. lost_reports
CREATE TABLE IF NOT EXISTS lost_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code VARCHAR(30) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id),
  item_name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  brand VARCHAR(100),
  color VARCHAR(80) NOT NULL,
  distinctive_features TEXT, -- private/verification-grade attributes, redacted publicly
  date_lost DATE NOT NULL,
  time_lost VARCHAR(20),
  last_known_location VARCHAR(255) NOT NULL,
  building_block VARCHAR(150),
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  contact_preference VARCHAR(30) NOT NULL DEFAULT 'in_app' CHECK (contact_preference IN ('in_app', 'email', 'phone')),
  status VARCHAR(40) NOT NULL DEFAULT 'LOST_REPORTED' CHECK (status IN (
    'DRAFT', 'LOST_REPORTED', 'POTENTIAL_MATCH', 'VERIFICATION_PENDING',
    'VERIFICATION_IN_PROGRESS', 'VERIFICATION_APPROVED', 'HANDOVER_PENDING',
    'RECOVERED', 'CLOSED', 'REJECTED', 'DISPUTED', 'EXPIRED',
    'ADMIN_REVIEW_REQUIRED', 'WITHDRAWN'
  )),
  is_draft BOOLEAN NOT NULL DEFAULT FALSE,
  is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason TEXT,
  ai_normalized_summary TEXT,
  ai_extracted_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lost_reports_user_id ON lost_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_lost_reports_category_id ON lost_reports(category_id);
CREATE INDEX IF NOT EXISTS idx_lost_reports_status ON lost_reports(status);
CREATE INDEX IF NOT EXISTS idx_lost_reports_date_lost ON lost_reports(date_lost);

-- 6. found_reports
CREATE TABLE IF NOT EXISTS found_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code VARCHAR(30) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id),
  item_name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  brand VARCHAR(100),
  color VARCHAR(80) NOT NULL,
  date_found DATE NOT NULL,
  time_found VARCHAR(20),
  found_location VARCHAR(255) NOT NULL,
  building_block VARCHAR(150),
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  custody_location VARCHAR(255) NOT NULL,
  additional_observations TEXT, -- hidden private observations for ownership verification ONLY
  is_anonymous_to_public BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(40) NOT NULL DEFAULT 'FOUND_REPORTED' CHECK (status IN (
    'FOUND_REPORTED', 'POTENTIAL_MATCH', 'VERIFICATION_PENDING',
    'VERIFICATION_IN_PROGRESS', 'VERIFICATION_APPROVED', 'HANDOVER_PENDING',
    'RECOVERED', 'CLOSED', 'REJECTED', 'DISPUTED', 'EXPIRED',
    'ADMIN_REVIEW_REQUIRED', 'WITHDRAWN'
  )),
  is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason TEXT,
  ai_normalized_summary TEXT,
  ai_extracted_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_found_reports_user_id ON found_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_found_reports_category_id ON found_reports(category_id);
CREATE INDEX IF NOT EXISTS idx_found_reports_status ON found_reports(status);
CREATE INDEX IF NOT EXISTS idx_found_reports_date_found ON found_reports(date_found);

-- 7. item_images
CREATE TABLE IF NOT EXISTS item_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type VARCHAR(10) NOT NULL CHECK (report_type IN ('lost', 'found')),
  lost_report_id UUID REFERENCES lost_reports(id) ON DELETE CASCADE,
  found_report_id UUID REFERENCES found_reports(id) ON DELETE CASCADE,
  storage_provider VARCHAR(30) NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local', 'supabase')),
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  width INTEGER,
  height INTEGER,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (report_type = 'lost' AND lost_report_id IS NOT NULL AND found_report_id IS NULL) OR
    (report_type = 'found' AND found_report_id IS NOT NULL AND lost_report_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_item_images_lost ON item_images(lost_report_id);
CREATE INDEX IF NOT EXISTS idx_item_images_found ON item_images(found_report_id);

-- 8. image_analysis
CREATE TABLE IF NOT EXISTS image_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  image_id UUID NOT NULL UNIQUE REFERENCES item_images(id) ON DELETE CASCADE,
  provider VARCHAR(50) NOT NULL,
  model_name VARCHAR(100) NOT NULL,
  ai_processed BOOLEAN NOT NULL DEFAULT FALSE,
  fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  detected_category VARCHAR(100),
  detected_item_type VARCHAR(150),
  primary_color VARCHAR(80),
  secondary_colors JSONB NOT NULL DEFAULT '[]'::jsonb,
  visible_brand VARCHAR(100),
  distinctive_visual_features JSONB NOT NULL DEFAULT '[]'::jsonb,
  structured_description TEXT,
  confidence_score NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (confidence_score >= 0 AND confidence_score <= 100),
  uncertainty_notes TEXT,
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. item_embeddings
CREATE TABLE IF NOT EXISTS item_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type VARCHAR(10) NOT NULL CHECK (report_type IN ('lost', 'found')),
  lost_report_id UUID REFERENCES lost_reports(id) ON DELETE CASCADE,
  found_report_id UUID REFERENCES found_reports(id) ON DELETE CASCADE,
  embedding_type VARCHAR(20) NOT NULL CHECK (embedding_type IN ('text', 'image')),
  provider VARCHAR(50) NOT NULL,
  model_name VARCHAR(100) NOT NULL,
  dimensions INTEGER NOT NULL CHECK (dimensions > 0),
  vector_data JSONB NOT NULL,
  ai_processed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (report_type = 'lost' AND lost_report_id IS NOT NULL AND found_report_id IS NULL) OR
    (report_type = 'found' AND found_report_id IS NOT NULL AND lost_report_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_item_embeddings_lost ON item_embeddings(lost_report_id);
CREATE INDEX IF NOT EXISTS idx_item_embeddings_found ON item_embeddings(found_report_id);

-- 10. potential_matches
CREATE TABLE IF NOT EXISTS potential_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_report_id UUID NOT NULL REFERENCES lost_reports(id) ON DELETE CASCADE,
  found_report_id UUID NOT NULL REFERENCES found_reports(id) ON DELETE CASCADE,
  overall_score NUMERIC(5, 2) NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
  confidence_tier VARCHAR(30) NOT NULL CHECK (confidence_tier IN ('HIGH_POTENTIAL_MATCH', 'POSSIBLE_MATCH', 'WEAK_MATCH', 'LOW_RELEVANCE')),
  status VARCHAR(40) NOT NULL DEFAULT 'POTENTIAL_MATCH' CHECK (status IN (
    'POTENTIAL_MATCH', 'VERIFICATION_PENDING', 'VERIFICATION_IN_PROGRESS',
    'VERIFICATION_APPROVED', 'HANDOVER_PENDING', 'RECOVERED', 'CLOSED',
    'REJECTED', 'DISPUTED', 'EXPIRED', 'ADMIN_REVIEW_REQUIRED'
  )),
  match_source VARCHAR(20) NOT NULL DEFAULT 'ai_engine' CHECK (match_source IN ('ai_engine', 'manual_admin')),
  explanation TEXT NOT NULL,
  reviewed_by UUID REFERENCES users(id),
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lost_report_id, found_report_id)
);

CREATE INDEX IF NOT EXISTS idx_potential_matches_lost ON potential_matches(lost_report_id);
CREATE INDEX IF NOT EXISTS idx_potential_matches_found ON potential_matches(found_report_id);
CREATE INDEX IF NOT EXISTS idx_potential_matches_score ON potential_matches(overall_score DESC);

-- 11. match_scores
CREATE TABLE IF NOT EXISTS match_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL UNIQUE REFERENCES potential_matches(id) ON DELETE CASCADE,
  image_similarity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  description_similarity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  category_similarity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  color_similarity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  location_proximity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  date_proximity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  brand_feature_similarity NUMERIC(5, 2) NOT NULL DEFAULT 0,
  weights_snapshot JSONB NOT NULL,
  factor_notes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. verification_questions
CREATE TABLE IF NOT EXISTS verification_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
  question_order INTEGER NOT NULL DEFAULT 1,
  question_text TEXT NOT NULL,
  question_category VARCHAR(50) NOT NULL DEFAULT 'hidden_attribute',
  expected_answer_keywords JSONB NOT NULL DEFAULT '[]'::jsonb, -- NEVER sent to claimant API
  expected_answer_summary TEXT NOT NULL, -- NEVER sent to claimant API
  generated_by_provider VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_questions_match ON verification_questions(match_id);

-- 13. verification_answers
CREATE TABLE IF NOT EXISTS verification_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES verification_questions(id) ON DELETE CASCADE,
  claimant_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  answer_text TEXT NOT NULL,
  evaluation_score NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (evaluation_score >= 0 AND evaluation_score <= 100),
  is_consistent BOOLEAN NOT NULL DEFAULT FALSE,
  evaluation_notes TEXT,
  requires_admin_review BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_answers_match ON verification_answers(match_id);
CREATE INDEX IF NOT EXISTS idx_verification_answers_claimant ON verification_answers(claimant_user_id);

-- 14. recovery_requests
CREATE TABLE IF NOT EXISTS recovery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL UNIQUE REFERENCES potential_matches(id) ON DELETE CASCADE,
  claimant_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  finder_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(40) NOT NULL DEFAULT 'VERIFICATION_PENDING' CHECK (status IN (
    'VERIFICATION_PENDING', 'VERIFICATION_IN_PROGRESS', 'VERIFICATION_APPROVED',
    'HANDOVER_PENDING', 'RECOVERED', 'CLOSED', 'REJECTED', 'DISPUTED',
    'EXPIRED', 'ADMIN_REVIEW_REQUIRED'
  )),
  handover_location VARCHAR(255),
  handover_scheduled_at TIMESTAMPTZ,
  handover_notes TEXT,
  claimant_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  claimant_confirmed_at TIMESTAMPTZ,
  finder_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  finder_confirmed_at TIMESTAMPTZ,
  admin_approved_by UUID REFERENCES users(id),
  admin_approved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recovery_requests_claimant ON recovery_requests(claimant_user_id);
CREATE INDEX IF NOT EXISTS idx_recovery_requests_finder ON recovery_requests(finder_user_id);

-- Recovery secure messages (part of secure communication between finder and claimant)
CREATE TABLE IF NOT EXISTS recovery_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recovery_request_id UUID NOT NULL REFERENCES recovery_requests(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_text TEXT NOT NULL,
  is_system_message BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. recovery_history
CREATE TABLE IF NOT EXISTS recovery_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recovery_request_id UUID NOT NULL REFERENCES recovery_requests(id) ON DELETE CASCADE,
  previous_status VARCHAR(40),
  new_status VARCHAR(40) NOT NULL,
  actor_user_id UUID REFERENCES users(id),
  actor_type VARCHAR(30) NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user', 'admin', 'agent', 'system')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(60) NOT NULL CHECK (type IN (
    'REPORT_SUBMITTED', 'POTENTIAL_MATCH_DETECTED', 'HIGH_CONFIDENCE_MATCH',
    'OWNERSHIP_VERIFICATION_REQUESTED', 'VERIFICATION_COMPLETED',
    'ADMIN_REVIEW_REQUIRED', 'HANDOVER_SCHEDULED', 'ITEM_RECOVERED',
    'REPORT_CLOSED', 'DISPUTE_OPENED', 'SYSTEM_ALERT'
  )),
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  related_entity_type VARCHAR(50),
  related_entity_id UUID,
  dedupe_key VARCHAR(200),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  delivery_channel VARCHAR(30) NOT NULL DEFAULT 'in_app' CHECK (delivery_channel IN ('in_app', 'email', 'both')),
  delivery_status VARCHAR(30) NOT NULL DEFAULT 'delivered' CHECK (delivery_status IN ('pending', 'delivered', 'failed')),
  delivery_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

-- 17. notification_preferences
CREATE TABLE IF NOT EXISTS notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_match BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_verification BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_handover BOOLEAN NOT NULL DEFAULT TRUE,
  notify_on_status_change BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. agent_executions
CREATE TABLE IF NOT EXISTS agent_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_event_id UUID,
  agent_name VARCHAR(80) NOT NULL,
  trigger_entity_type VARCHAR(50) NOT NULL,
  trigger_entity_id UUID NOT NULL,
  status VARCHAR(30) NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'requires_approval')),
  provider_used VARCHAR(50),
  fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  input_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  duration_ms INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_executions_agent ON agent_executions(agent_name, status);

-- 19. workflow_events
CREATE TABLE IF NOT EXISTS workflow_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id UUID NOT NULL,
  idempotency_key VARCHAR(200) NOT NULL UNIQUE,
  status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'awaiting_human_approval')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(50),
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(60) NOT NULL,
  resource_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

-- 21. disputes
CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES potential_matches(id) ON DELETE CASCADE,
  recovery_request_id UUID REFERENCES recovery_requests(id) ON DELETE SET NULL,
  raised_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED_CLAIMANT', 'RESOLVED_FINDER', 'DISMISSED')),
  resolved_by_admin_id UUID REFERENCES users(id),
  resolution_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. system_settings
CREATE TABLE IF NOT EXISTS system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key VARCHAR(100) NOT NULL UNIQUE,
  setting_value JSONB NOT NULL,
  description TEXT,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
