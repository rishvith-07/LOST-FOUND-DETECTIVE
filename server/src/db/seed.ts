import bcrypt from 'bcryptjs';
import { db } from './database.js';

export async function seedDevelopmentData(): Promise<void> {
  await db.init();

  const existingUsers = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  if (Number(existingUsers.rows[0]?.count || 0) > 0) {
    return;
  }

  const rolesRes = await db.query<{ id: string; name: string }>('SELECT id, name FROM roles');
  const roleMap = new Map(rolesRes.rows.map((r) => [r.name, r.id]));

  const categoriesRes = await db.query<{ id: string; slug: string }>('SELECT id, slug FROM categories');
  const catMap = new Map(categoriesRes.rows.map((c) => [c.slug, c.id]));

  const demoPasswordHash = await bcrypt.hash('Detective@2026!', 10);

  const usersToSeed = [
    {
      email: 'student@campus.edu',
      role: 'student',
      fullName: 'Aarav Mehta',
      phone: '+1-555-0101',
      organization: 'Horizon Institute of Technology',
      department: 'Computer Science',
    },
    {
      email: 'finder@campus.edu',
      role: 'finder',
      fullName: 'Maya Lin',
      phone: '+1-555-0102',
      organization: 'Horizon Institute of Technology',
      department: 'Campus Security & Student Volunteers',
    },
    {
      email: 'admin@campus.edu',
      role: 'admin',
      fullName: 'Elena Vance',
      phone: '+1-555-0103',
      organization: 'Horizon Institute of Technology',
      department: 'Student Affairs & Lost/Found Office',
    },
    {
      email: 'superadmin@campus.edu',
      role: 'super_admin',
      fullName: 'Marcus Sterling',
      phone: '+1-555-0100',
      organization: 'Horizon Institute of Technology',
      department: 'IT & Platform Governance',
    },
  ];

  const userIds: Record<string, string> = {};

  for (const u of usersToSeed) {
    const roleId = roleMap.get(u.role);
    if (!roleId) continue;

    const insertedUser = await db.query<{ id: string }>(
      `INSERT INTO users (role_id, email, password_hash, is_email_verified, is_active)
       VALUES ($1, $2, $3, TRUE, TRUE)
       RETURNING id`,
      [roleId, u.email, demoPasswordHash]
    );
    const userId = insertedUser.rows[0].id;
    userIds[u.role] = userId;

    await db.query(
      `INSERT INTO profiles (user_id, full_name, phone, organization, department)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, u.fullName, u.phone, u.organization, u.department]
    );

    await db.query(
      `INSERT INTO notification_preferences (user_id) VALUES ($1)`,
      [userId]
    );
  }

  // Sample realistic lost and found items (strictly sanitized public info)
  const electronicsId = catMap.get('electronics')!;
  const walletsId = catMap.get('wallets')!;
  const laptopsId = catMap.get('laptops')!;

  await db.query(
    `INSERT INTO lost_reports (
      report_code, user_id, category_id, item_name, description, brand, color,
      distinctive_features, date_lost, time_lost, last_known_location, building_block, status
    ) VALUES (
      'LOST-2026-1001', $1, $2, 'Black Wireless Over-Ear Headphones',
      'Matte black Bluetooth over-ear headphones lost near the main study hall.',
      'Sony', 'Black',
      'Small silver scratch on left earcup hinge; stored inside a charcoal zip pouch with a USB-C cable.',
      CURRENT_DATE - INTERVAL '2 days', '15:30', 'Central Library 2nd Floor', 'Building B - North Wing', 'LOST_REPORTED'
    )`,
    [userIds.student, electronicsId]
  );

  await db.query(
    `INSERT INTO lost_reports (
      report_code, user_id, category_id, item_name, description, brand, color,
      distinctive_features, date_lost, time_lost, last_known_location, building_block, status
    ) VALUES (
      'LOST-2026-1002', $1, $2, 'Brown Leather Bifold Wallet',
      'Slim brown leather wallet dropped between the cafeteria and parking shuttle stop.',
      'Fossil', 'Brown',
      'Contains a faded blue metro card and initials A.M. embossed inside the card slot.',
      CURRENT_DATE - INTERVAL '1 day', '12:15', 'Student Union Cafeteria', 'Union Hall', 'LOST_REPORTED'
    )`,
    [userIds.student, walletsId]
  );

  await db.query(
    `INSERT INTO found_reports (
      report_code, user_id, category_id, item_name, description, brand, color,
      date_found, time_found, found_location, building_block, custody_location,
      additional_observations, is_anonymous_to_public, status
    ) VALUES (
      'FOUND-2026-2001', $1, $2, 'Space Gray 14-inch Laptop Sleeve & Charger',
      'Found a padded gray laptop sleeve containing a 65W charger left on a seminar table.',
      'Apple', 'Gray',
      CURRENT_DATE - INTERVAL '1 day', '17:00', 'Engineering Seminar Room 304', 'Engineering Block C',
      'Campus Security Front Desk - Locker 4',
      'Has a small green robotics club sticker on the inside flap and a braided white cable.',
      FALSE, 'FOUND_REPORTED'
    )`,
    [userIds.finder, laptopsId]
  );

  await db.query(
    `INSERT INTO audit_logs (actor_user_id, actor_role, action, resource_type, details)
     VALUES ($1, 'super_admin', 'SYSTEM_SEEDED', 'database', '{"message":"Initial development accounts and sample reports seeded"}'::jsonb)`,
    [userIds.super_admin]
  );
}
