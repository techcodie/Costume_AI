/** Entry point. Configuration is read HERE and nowhere else in the package. */
import { buildServer } from './app.js';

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

const app = await buildServer({ databaseUrl, jwtSecret, logger: true });
await app.listen({ port: Number(process.env['PORT'] ?? 3001), host: '0.0.0.0' });
