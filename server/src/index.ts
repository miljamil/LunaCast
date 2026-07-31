import { createServer } from 'node:http';
import { config } from './config';
import { logger } from './logger';
import { attachIngestServer } from './ws/ingestServer';
import { sessionRegistry } from './relay/SessionRegistry';

const httpServer = createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'lunacast-relay',
        sessions: sessionRegistry.size,
        maxSessions: config.MAX_SESSIONS,
      }),
    );
    return;
  }
  res.writeHead(404).end();
});

attachIngestServer(httpServer);

httpServer.listen(config.PORT, config.HOST, () => {
  logger.info(
    { host: config.HOST, port: config.PORT },
    'LunaCast relay listening — ws path: /ingest',
  );
});

const shutdown = (sig: string): void => {
  logger.info({ sig }, 'shutting down');
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
