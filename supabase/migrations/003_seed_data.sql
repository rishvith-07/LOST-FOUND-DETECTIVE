-- ==============================================================================
-- Lost & Found Detective — Seed Data (Roles, Categories, System Settings)
-- ==============================================================================

-- Seed Roles
INSERT INTO roles (name, display_name, description, permissions) VALUES
  ('student', 'Student / General User', 'Can report lost and found items, view matches, verify ownership, and track recovery.', '["report:lost","report:found","match:view","verification:submit","recovery:participate","notification:read"]'::jsonb),
  ('finder', 'Finder', 'Can submit found items, respond to verification inquiries, and coordinate handovers.', '["report:found","report:lost","match:view","recovery:handover","notification:read"]'::jsonb),
  ('admin', 'Administrator', 'Can moderate reports, review matches and verifications, manage users and disputes.', '["admin:dashboard","users:manage","reports:manage","matches:review","verification:review","disputes:manage","categories:manage","agents:view","analytics:view"]'::jsonb),
  ('super_admin', 'Super Administrator', 'Full platform control including AI provider configuration, audit logs, and admin accounts.', '["*"]'::jsonb)
ON CONFLICT (name) DO NOTHING;

-- Seed 13 Item Categories
INSERT INTO categories (name, slug, description, icon, sort_order) VALUES
  ('Electronics', 'electronics', 'Headphones, chargers, cameras, speakers, and portable gadgets.', 'Cpu', 1),
  ('Mobile Phones', 'mobile-phones', 'Smartphones and mobile devices.', 'Smartphone', 2),
  ('Laptops', 'laptops', 'Laptops, notebooks, tablets, and sleeves.', 'Laptop', 3),
  ('Wallets', 'wallets', 'Wallets, cardholders, and coin purses.', 'Wallet', 4),
  ('ID Cards', 'id-cards', 'Student IDs, access badges, passports, and driver licenses.', 'CreditCard', 5),
  ('Books', 'books', 'Textbooks, notebooks, folders, and study materials.', 'BookOpen', 6),
  ('Bags', 'bags', 'Backpacks, tote bags, messenger bags, and luggage.', 'Briefcase', 7),
  ('Keys', 'keys', 'House keys, vehicle keys, keychains, and fobs.', 'Key', 8),
  ('Clothing', 'clothing', 'Jackets, hoodies, scarves, hats, and apparel.', 'Shirt', 9),
  ('Watches', 'watches', 'Wristwatches, smartwatches, and fitness trackers.', 'Watch', 10),
  ('Jewelry', 'jewelry', 'Rings, necklaces, bracelets, and earrings.', 'Gem', 11),
  ('Accessories', 'accessories', 'Glasses, water bottles, umbrellas, and personal items.', 'Glasses', 12),
  ('Other', 'other', 'Miscellaneous lost or found items.', 'Package', 13)
ON CONFLICT (slug) DO NOTHING;

-- Seed Default System Settings
INSERT INTO system_settings (setting_key, setting_value, description, is_public) VALUES
  (
    'matching_weights',
    '{"imageSimilarity":30,"descriptionSimilarity":20,"category":15,"color":10,"locationProximity":10,"dateProximity":10,"brandAndFeatures":5}'::jsonb,
    'Configurable weights (must total 100) for the intelligent lost-and-found matching engine.',
    TRUE
  ),
  (
    'matching_thresholds',
    '{"highPotential":85,"possibleMatch":65,"weakMatch":40,"minReportScore":40}'::jsonb,
    'Score thresholds for classifying match candidates.',
    TRUE
  ),
  (
    'ai_provider_config',
    '{"preferredProvider":"auto","enableImageAnalysis":true,"enableEmbeddings":true,"enableVerificationLLM":true,"maxVerificationAttempts":3}'::jsonb,
    'AI provider preferences and verification safety limits.',
    FALSE
  ),
  (
    'platform_config',
    '{"platformName":"Lost & Found Detective","defaultCampus":"Main University Campus","requireEmailVerification":false,"maxImagesPerReport":5,"maxImageSizeMb":5}'::jsonb,
    'General platform settings.',
    TRUE
  )
ON CONFLICT (setting_key) DO NOTHING;
