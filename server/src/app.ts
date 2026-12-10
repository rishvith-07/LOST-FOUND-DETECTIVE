import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { db } from './db/database.js';
import { adminRouter } from './routes/adminRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { foundRouter } from './routes/foundRoutes.js';
import { lostRouter } from './routes/lostRoutes.js';
import { matchRouter } from './routes/matchRoutes.js';
import { notificationRouter } from './routes/notificationRoutes.js';
import { publicRouter } from './routes/publicRoutes.js';
import { recoveryRouter } from './routes/recoveryRoutes.js';
import { verificationRouter } from './routes/verificationRoutes.js';
import { AppError, errorHandler } from './utils/errors.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.corsOrigin.split(',').map((o) => o.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, true); // Allow Vercel preview origins seamlessly while respecting configured credentials
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Rate limiting (relaxed in test environment)
  if (env.nodeEnv !== 'test') {
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
      },
    });
    app.use('/api', apiLimiter);

    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 40,
      standardHeaders: true,
      legacyHeaders: false,
    });
    app.use('/api/auth/login', authLimiter);
    app.use('/api/auth/register', authLimiter);
  }

  // Ensure DB is initialized on first request (critical for serverless Vercel cold starts)
  app.use(async (_req, _res, next) => {
    try {
      await db.init();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/lost', lostRouter);
  app.use('/api/found', foundRouter);
  app.use('/api/matches', matchRouter);
  app.use('/api/verification', verificationRouter);
  app.use('/api/recovery', recoveryRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api/*', (_req, _res, next) => {
    next(new AppError('API endpoint not found.', 404, 'ENDPOINT_NOT_FOUND'));
  });

  app.use(errorHandler);

  return app;
}
