-- ==============================================================================
-- Lost & Found Detective — Supabase Row Level Security (RLS) Policies
-- Note: Backend Express service connects with privileged role or enforces RBAC,
-- and these policies protect direct Supabase PostgREST / client access.
-- ==============================================================================

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE lost_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE found_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE potential_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE recovery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view and update their own profile
DROP POLICY IF EXISTS profiles_self_select ON profiles;
CREATE POLICY profiles_self_select ON profiles
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS profiles_self_update ON profiles;
CREATE POLICY profiles_self_update ON profiles
  FOR UPDATE USING (auth.uid() = user_id);

-- Lost reports: owners can manage their own reports
DROP POLICY IF EXISTS lost_reports_owner_all ON lost_reports;
CREATE POLICY lost_reports_owner_all ON lost_reports
  FOR ALL USING (auth.uid() = user_id);

-- Found reports: public can browse non-draft active found reports (sensitive fields filtered at API/view layer)
DROP POLICY IF EXISTS found_reports_owner_all ON found_reports;
CREATE POLICY found_reports_owner_all ON found_reports
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS found_reports_public_read ON found_reports;
CREATE POLICY found_reports_public_read ON found_reports
  FOR SELECT USING (status NOT IN ('REJECTED', 'WITHDRAWN'));

-- Notifications: users only see their own notifications
DROP POLICY IF EXISTS notifications_self_all ON notifications;
CREATE POLICY notifications_self_all ON notifications
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS notification_prefs_self_all ON notification_preferences;
CREATE POLICY notification_prefs_self_all ON notification_preferences
  FOR ALL USING (auth.uid() = user_id);

-- Verification answers: only the claimant can read/write their own answers
DROP POLICY IF EXISTS verification_answers_claimant ON verification_answers;
CREATE POLICY verification_answers_claimant ON verification_answers
  FOR ALL USING (auth.uid() = claimant_user_id);

-- Recovery requests: involved parties only
DROP POLICY IF EXISTS recovery_requests_parties ON recovery_requests;
CREATE POLICY recovery_requests_parties ON recovery_requests
  FOR SELECT USING (auth.uid() = claimant_user_id OR auth.uid() = finder_user_id);
