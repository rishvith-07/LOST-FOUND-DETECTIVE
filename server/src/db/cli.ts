import { db } from './database.js';
import { resetDemoData, seedDemoData } from './demoSeed.js';
import { seedDevelopmentData } from './seed.js';

const command = process.argv[2] || 'migrate';

async function main(): Promise<void> {
  try {
    await db.init();
    if (command === 'seed') {
      await seedDevelopmentData();
      console.log('Database migrated and baseline development accounts seeded.');
    } else if (command === 'seed:demo') {
      const summary = await seedDemoData();
      console.log('Realistic demo dataset seeded successfully:', summary);
    } else if (command === 'reset:demo') {
      await resetDemoData();
      const summary = await seedDemoData();
      console.log('Demo database reset and realistic demo dataset re-seeded:', summary);
    } else {
      console.log(`Database migrations completed (driver: ${db.getDriver()}).`);
    }
    await db.close();
    process.exit(0);
  } catch (err) {
    console.error('Database CLI error:', err);
    process.exit(1);
  }
}

main();
