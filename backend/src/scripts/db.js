
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.resolve(__dirname, '../../.data');

mkdirSync(dbPath, { recursive: true });

const db = await MongoMemoryServer.create({
  instance: {
    port: 27017,
    dbName: 'school',
    dbPath,
    storageEngine: 'wiredTiger',
  },
});

console.log(`MongoDB on ${db.getUri()} (data in backend/.data)`);

const shutdown = async () => {
  await db.stop({ doCleanup: false });
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
