/** Entry point. Configuration is read HERE and nowhere else in the package. */
import { buildServer } from './app.js';
import { MoodboardConfigError, readMoodboardConfig, type MoodboardConfig } from './moodboards/config.js';
import { PinterestConfigError, readPinterestConfig } from './moodboards/pinterest.js';
import { readStockConfig, StockConfigError, type StockConfig } from './moodboards/stock.js';

const databaseUrl = process.env['DATABASE_URL_APP'] ?? process.env['DATABASE_URL'];
const jwtSecret = process.env['JWT_SECRET'];

if (databaseUrl === undefined || databaseUrl === '') {
  process.stderr.write('DATABASE_URL_APP is not set.\n');
  process.exit(2);
}
if (jwtSecret === undefined || jwtSecret.length < 32) {
  // Refuse rather than generate one. A server that invents a secret at boot
  // issues tokens that stop verifying on the next deploy, and every pod in a
  // replica set disagrees with every other.
  process.stderr.write('JWT_SECRET is not set, or is shorter than 32 characters.\n');
  process.exit(2);
}

const storageEndpoint = process.env['S3_ENDPOINT'];
const storageBucket = process.env['S3_BUCKET'];
const storageKeyId = process.env['S3_ACCESS_KEY_ID'];
const storageSecret = process.env['S3_SECRET_ACCESS_KEY'];
if (
  storageEndpoint === undefined || storageBucket === undefined ||
  storageKeyId === undefined || storageSecret === undefined
) {
  process.stderr.write(
    'S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are all required.\n',
  );
  process.exit(2);
}

let moodboards: MoodboardConfig;
let pinterest: ReturnType<typeof readPinterestConfig>;
let stock: StockConfig | null;
try {
  moodboards = readMoodboardConfig(process.env);
  pinterest = readPinterestConfig(process.env);
  stock = readStockConfig(process.env);
} catch (error) {
  if (!(error instanceof MoodboardConfigError) && !(error instanceof PinterestConfigError)
    && !(error instanceof StockConfigError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}

const app = await buildServer({
  databaseUrl,
  jwtSecret,
  logger: true,
  moodboards,
  pinterest,
  stock,
  storage: {
    endpoint: storageEndpoint,
    bucket: storageBucket,
    accessKeyId: storageKeyId,
    secretAccessKey: storageSecret,
    region: process.env['S3_REGION'] ?? 'us-east-1',
  },
});
await app.listen({ port: Number(process.env['PORT'] ?? 3001), host: process.env['HOST'] ?? '0.0.0.0' });
