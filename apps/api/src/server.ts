import { buildApp } from './app.js';
import { connection } from './db/client.js';
const app = await buildApp();
app.addHook('onClose',async () => { await connection.end(); });
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,() => { void app.close(); });
try { await app.listen({port:Number(process.env.PORT || 4000),host:process.env.HOST || '0.0.0.0'}); }
catch (error) { app.log.error(error); await app.close(); process.exitCode = 1; }

