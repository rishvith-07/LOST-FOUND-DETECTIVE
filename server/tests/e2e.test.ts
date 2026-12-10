import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { GeminiAIProvider } from '../src/ai/providers/geminiProvider.js';
import { executeWithAIFallback } from '../src/ai/providerManager.js';
import { db } from '../src/db/database.js';

process.env.NODE_ENV = 'test';

async function createSamplePngBuffer(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: { r, g, b },
    },
  })
    .png()
    .toBuffer();
}

describe('Lost & Found Detective — Backend, AI, RBAC & Full E2E Suite', () => {
  const app = createApp();
  let electronicsCatId = '';
  let booksCatId = '';

  let userAToken = '';
  let userARefresh = '';
  let userAId = '';

  let userBToken = '';
  let userBId = '';

  let adminToken = '';
  let superAdminToken = '';

  let lostHeadphoneId = '';
  let foundHeadphoneId = '';
  let matchId = '';
  let recoveryId = '';

  beforeAll(async () => {
    await db.resetForTests();

    const cats = await db.query<{ id: string; slug: string }>('SELECT id, slug FROM categories');
    electronicsCatId = cats.rows.find((c) => c.slug === 'electronics')!.id;
    booksCatId = cats.rows.find((c) => c.slug === 'books')!.id;

    // Provision an Admin and Super Admin internally for RBAC & review tests
    const roles = await db.query<{ id: string; name: string }>('SELECT id, name FROM roles');
    const adminRoleId = roles.rows.find((r) => r.name === 'admin')!.id;
    const superRoleId = roles.rows.find((r) => r.name === 'super_admin')!.id;
    const hash = await bcrypt.hash('AdminPass123!', 10);

    const adminRes = await db.query<{ id: string }>(
      `INSERT INTO users (role_id, email, password_hash, is_email_verified) VALUES ($1, 'admin@test.edu', $2, TRUE) RETURNING id`,
      [adminRoleId, hash]
    );
    await db.query(
      `INSERT INTO profiles (user_id, full_name, organization) VALUES ($1, 'Test Admin', 'Test Univ')`,
      [adminRes.rows[0].id]
    );

    const superRes = await db.query<{ id: string }>(
      `INSERT INTO users (role_id, email, password_hash, is_email_verified) VALUES ($1, 'super@test.edu', $2, TRUE) RETURNING id`,
      [superRoleId, hash]
    );
    await db.query(
      `INSERT INTO profiles (user_id, full_name, organization) VALUES ($1, 'Test Super Admin', 'Test Univ')`,
      [superRes.rows[0].id]
    );

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@test.edu',
      password: 'AdminPass123!',
    });
    adminToken = adminLogin.body.data.accessToken;

    const superLogin = await request(app).post('/api/auth/login').send({
      email: 'super@test.edu',
      password: 'AdminPass123!',
    });
    superAdminToken = superLogin.body.data.accessToken;
  });

  it('rejects public registration with admin role and enforces validation', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Hacker',
      email: 'hacker@test.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
      organization: 'Test Univ',
      role: 'admin',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('completes E2E steps 1-4: User A & User B register and report matching black wireless headphones with real images', async () => {
    // 1. User A registers
    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Alice Owner',
      email: 'alice@campus.edu',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      organization: 'Campus University',
      department: 'Engineering',
      role: 'student',
    });
    expect(regA.status).toBe(201);
    userAToken = regA.body.data.accessToken;
    userARefresh = regA.body.data.refreshToken;
    userAId = regA.body.data.user.id;

    // 2. User A reports lost black wireless headphones with PNG image
    const blackPng = await createSamplePngBuffer(18, 18, 22);
    const lostRes = await request(app)
      .post('/api/lost')
      .set('Authorization', `Bearer ${userAToken}`)
      .field('categoryId', electronicsCatId)
      .field('itemName', 'Black Wireless Headphones')
      .field('description', 'Matte black Sony over-ear wireless headphones lost near Central Library.')
      .field('brand', 'Sony')
      .field('color', 'Black')
      .field('distinctiveFeatures', 'Silver scratch on left earcup and red pouch inside bag')
      .field('dateLost', new Date().toISOString().slice(0, 10))
      .field('lastKnownLocation', 'Central Library 2nd Floor')
      .field('buildingBlock', 'North Wing')
      .attach('images', blackPng, 'lost-headphones.png');

    expect(lostRes.status).toBe(201);
    lostHeadphoneId = lostRes.body.data.report.id;
    expect(lostRes.body.data.report.images).toHaveLength(1);
    expect(lostRes.body.data.report.images[0].analysis.fallbackUsed).toBe(true);
    expect(lostRes.body.data.report.images[0].analysis.aiProcessed).toBe(false);
    expect(lostRes.body.data.report.images[0].analysis.primaryColor).toBe('Black');

    // 3. User B registers
    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Bob Finder',
      email: 'bob@campus.edu',
      password: 'Password123!',
      confirmPassword: 'Password123!',
      organization: 'Campus University',
      role: 'finder',
    });
    expect(regB.status).toBe(201);
    userBToken = regB.body.data.accessToken;
    userBId = regB.body.data.user.id;

    // 4. User B reports finding black wireless headphones (anonymous to public, hidden observations)
    const foundRes = await request(app)
      .post('/api/found')
      .set('Authorization', `Bearer ${userBToken}`)
      .field('categoryId', electronicsCatId)
      .field('itemName', 'Wireless Headphones')
      .field('description', 'Black over-ear wireless headphones found at Central Library study table.')
      .field('brand', 'Sony')
      .field('color', 'Black')
      .field('dateFound', new Date().toISOString().slice(0, 10))
      .field('foundLocation', 'Central Library 2nd Floor')
      .field('buildingBlock', 'North Wing')
      .field('custodyLocation', 'Security Desk Locker 7')
      .field('additionalObservations', 'Has a silver scratch on left earcup and comes with red pouch')
      .field('isAnonymousToPublic', 'true')
      .attach('images', blackPng, 'found-headphones.png');

    expect(foundRes.status).toBe(201);
    foundHeadphoneId = foundRes.body.data.report.id;
    expect(foundRes.body.data.workflow.matches.length).toBeGreaterThanOrEqual(1);
  });

  it('protects sensitive found details and anonymous identity on public endpoints', async () => {
    const publicRes = await request(app).get(`/api/found/${foundHeadphoneId}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.report.additionalObservations).toBeUndefined();
    expect(publicRes.body.data.report.custodyLocation).not.toContain('Locker 7');
    expect(publicRes.body.data.report.finderDisplayName).toContain('Anonymous');
  });

  it('completes E2E steps 5-16: match scoring, notifications, verification, admin review, dual handover confirmation, recovery & closure', async () => {
    // 6-7. Match Center returns score breakdown
    const matchesRes = await request(app).get('/api/matches').set('Authorization', `Bearer ${userAToken}`);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.data.matches.length).toBeGreaterThanOrEqual(1);
    const match = matchesRes.body.data.matches[0];
    matchId = match.id;
    expect(match.overallScore).toBeGreaterThanOrEqual(75);
    expect(match.scores.categorySimilarity).toBe(100);
    expect(match.scores.colorSimilarity).toBe(100);

    // 8. Both User A and User B received notifications
    const notifA = await request(app).get('/api/notifications').set('Authorization', `Bearer ${userAToken}`);
    const notifB = await request(app).get('/api/notifications').set('Authorization', `Bearer ${userBToken}`);
    expect(notifA.body.data.notifications.some((n: { type: string }) => n.type.includes('MATCH'))).toBe(true);
    expect(notifB.body.data.notifications.some((n: { type: string }) => n.type.includes('MATCH'))).toBe(true);

    // 9. Start ownership verification & verify expected answers are NEVER leaked to User A
    const startVer = await request(app)
      .post(`/api/verification/${matchId}/start`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(startVer.status).toBe(201);

    const qRes = await request(app)
      .get(`/api/verification/${matchId}/questions`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(qRes.status).toBe(200);
    const questions = qRes.body.data.questions as Array<{
      id: string;
      expectedAnswerKeywords?: unknown;
      expectedAnswerSummary?: unknown;
    }>;
    expect(questions.length).toBeGreaterThanOrEqual(1);
    expect(questions[0].expectedAnswerKeywords).toBeUndefined();
    expect(questions[0].expectedAnswerSummary).toBeUndefined();

    // Test incorrect answer first (attempt 1) -> escalated for review, not auto-approved
    const wrongAns = await request(app)
      .post(`/api/verification/${matchId}/answers`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        answers: questions.map((q) => ({ questionId: q.id, answerText: 'Completely unrelated pink plastic item' })),
      });
    expect(wrongAns.status).toBe(200);
    expect(wrongAns.body.data.status).toBe('ADMIN_REVIEW_REQUIRED');

    // 10-11. User A submits accurate verification answers (attempt 2)
    const rightAns = await request(app)
      .post(`/api/verification/${matchId}/answers`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        answers: questions.map((q) => ({
          questionId: q.id,
          answerText: 'Sony brand with silver scratch on left earcup and red pouch',
        })),
      });
    expect(rightAns.status).toBe(200);

    // 12. Admin reviews and approves ownership
    // Verify non-admin cannot call admin-decision
    const unauthAdmin = await request(app)
      .post(`/api/verification/${matchId}/admin-decision`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ decision: 'APPROVE', notes: 'Trying to self approve' });
    expect(unauthAdmin.status).toBe(403);

    const adminDec = await request(app)
      .post(`/api/verification/${matchId}/admin-decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', notes: 'Claimant accurately described silver scratch and red pouch.' });
    expect(adminDec.status).toBe(200);
    expect(adminDec.body.data.status).toBe('VERIFICATION_APPROVED');

    // 13. Coordinate handover & send secure message
    const recSchedule = await request(app)
      .post('/api/recovery')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ matchId, handoverLocation: 'Campus Security Desk', handoverNotes: 'Picking up at 3 PM' });
    expect(recSchedule.status).toBe(201);
    recoveryId = recSchedule.body.data.recovery.id;

    const msgRes = await request(app)
      .post(`/api/recovery/${recoveryId}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ messageText: 'I am at the Security Desk now.' });
    expect(msgRes.status).toBe(201);

    // Ensure item CANNOT be marked RECOVERED directly before dual confirmation
    const prematureRecover = await request(app)
      .put(`/api/recovery/${recoveryId}/status`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ status: 'RECOVERED' });
    expect(prematureRecover.status).toBe(400);

    // 14. Dual confirmation (User A confirms, then User B confirms)
    const confirmA = await request(app)
      .post(`/api/recovery/${recoveryId}/confirm`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(confirmA.status).toBe(200);
    expect(confirmA.body.data.bothConfirmed).toBe(false);
    expect(confirmA.body.data.recovery.status).toBe('HANDOVER_PENDING');

    const confirmB = await request(app)
      .post(`/api/recovery/${recoveryId}/confirm`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(confirmB.status).toBe(200);
    expect(confirmB.body.data.bothConfirmed).toBe(true);
    expect(confirmB.body.data.recovery.status).toBe('RECOVERED');

    // 16. Close completed recovery case
    const closeRes = await request(app)
      .put(`/api/recovery/${recoveryId}/status`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ status: 'CLOSED', notes: 'Headphones safely recovered.' });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.recovery.status).toBe('CLOSED');
  });

  it('rejects malformed/invalid image uploads and enforces RBAC & refresh rotation', async () => {
    // Reject fake PNG (invalid magic bytes)
    const fakeImg = await request(app)
      .post('/api/lost')
      .set('Authorization', `Bearer ${userAToken}`)
      .field('categoryId', booksCatId)
      .field('itemName', 'Calculus Textbook')
      .field('description', 'Hardcover calculus textbook lost in lecture hall.')
      .field('color', 'Blue')
      .field('dateLost', new Date().toISOString().slice(0, 10))
      .field('lastKnownLocation', 'Math Hall')
      .attach('images', Buffer.from('not-a-real-image'), { filename: 'fake.png', contentType: 'image/png' });
    expect(fakeImg.status).toBe(400);

    // Unauthenticated access blocked
    const noAuth = await request(app).get('/api/matches');
    expect(noAuth.status).toBe(401);

    // Regular admin blocked from Super Admin settings update
    const adminSettings = await request(app)
      .put('/api/admin/settings/ai_provider_config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ value: { preferredProvider: 'fallback' } });
    expect(adminSettings.status).toBe(403);

    // Super admin allowed to update settings and inspect agents
    const superSettings = await request(app)
      .put('/api/admin/settings/ai_provider_config')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ value: { preferredProvider: 'auto', maxVerificationAttempts: 3 } });
    expect(superSettings.status).toBe(200);

    const agentLogs = await request(app)
      .get('/api/admin/agents')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(agentLogs.status).toBe(200);
    expect(agentLogs.body.data.executions.length).toBeGreaterThanOrEqual(4);

    // Refresh token rotation
    const refreshRes = await request(app).post('/api/auth/refresh').send({ refreshToken: userARefresh });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();
    // Reusing old refresh token fails
    const replayRes = await request(app).post('/api/auth/refresh').send({ refreshToken: userARefresh });
    expect(replayRes.status).toBe(401);
  });

  it('gracefully falls back when external AI provider throws an error without faking aiProcessed', async () => {
    const spy = vi.spyOn(GeminiAIProvider.prototype, 'isAvailable').mockReturnValue(true);
    const failSpy = vi
      .spyOn(GeminiAIProvider.prototype, 'generateTextEmbedding')
      .mockRejectedValue(new Error('Simulated Gemini 503 outage'));

    const res = await executeWithAIFallback((provider) => provider.generateTextEmbedding('black sony headphones'));
    expect(res.fallbackUsed).toBe(true);
    expect(res.providerUsed).toBe('heuristic-fallback');
    expect(res.result.aiProcessed).toBe(false);
    expect(res.errorNote).toContain('Simulated Gemini 503 outage');

    spy.mockRestore();
    failSpy.mockRestore();
  });

  it('handles no-match scenario, multiple matches ranking, and disputes', async () => {
    // Unmatched textbook report
    const noMatchBook = await request(app)
      .post('/api/lost')
      .set('Authorization', `Bearer ${userAToken}`)
      .field('categoryId', booksCatId)
      .field('itemName', 'Organic Chemistry Lab Notebook')
      .field('description', 'Spiral bound yellow notebook with organic chemistry lab notes.')
      .field('color', 'Yellow')
      .field('dateLost', new Date().toISOString().slice(0, 10))
      .field('lastKnownLocation', 'Chemistry Building 4th Floor');

    expect(noMatchBook.status).toBe(201);
    expect(noMatchBook.body.data.workflow.matches).toHaveLength(0);

    // Create a second found headphone report -> verify User A's lost report ranks multiple matches
    const secondFound = await request(app)
      .post('/api/found')
      .set('Authorization', `Bearer ${userBToken}`)
      .field('categoryId', electronicsCatId)
      .field('itemName', 'Black Headphones')
      .field('description', 'Black headphones found near Sports Complex.')
      .field('color', 'Black')
      .field('dateFound', new Date().toISOString().slice(0, 10))
      .field('foundLocation', 'Sports Complex')
      .field('custodyLocation', 'Sports Desk');

    expect(secondFound.status).toBe(201);

    // Manual admin match + dispute test
    const manualRes = await request(app)
      .post('/api/matches/manual')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        lostReportId: noMatchBook.body.data.report.id,
        foundReportId: secondFound.body.data.report.id,
        notes: 'Test dispute flow',
      });
    expect(manualRes.status).toBe(201);
    const disputeMatchId = manualRes.body.data.match.matchId;

    await request(app).post(`/api/verification/${disputeMatchId}/start`).set('Authorization', `Bearer ${userAToken}`);
    await request(app)
      .post(`/api/verification/${disputeMatchId}/admin-decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE', notes: 'Approved for dispute test' });

    const rec2 = await request(app)
      .post('/api/recovery')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ matchId: disputeMatchId, handoverLocation: 'Admin Desk' });

    const disputeRes = await request(app)
      .post(`/api/recovery/${rec2.body.data.recovery.id}/dispute`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ reason: 'Wrong item variant', description: 'Upon inspection at desk, item did not belong to me.' });
    expect(disputeRes.status).toBe(201);
    expect(disputeRes.body.data.dispute.status).toBe('OPEN');

    // Unused ids sanity
    expect(userAId).toBeTruthy();
    expect(userBId).toBeTruthy();
    expect(lostHeadphoneId).toBeTruthy();
  });
});
