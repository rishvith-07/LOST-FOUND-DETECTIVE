import { createApp } from './app.js';
import { env } from './config/env.js';
import { db } from './db/database.js';
import { seedDevelopmentData } from './db/seed.js';

async function bootstrap() {
  await db.init();
  if (env.nodeEnv === 'development') {
    await seedDevelopmentData();
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(
      `Lost & Found Detective API listening on http://localhost:${env.port} (DB driver: ${db.getDriver()})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
