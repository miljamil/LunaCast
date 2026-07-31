import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default('0.0.0.0'),
  INGEST_TOKEN: z.string().min(8, 'INGEST_TOKEN must be at least 8 chars'),
  FFMPEG_PATH: z.string().default('ffmpeg'),
  MAX_SESSIONS: z.coerce.number().int().positive().default(8),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
});

export type AppConfig = z.infer<typeof schema>;

export const config: AppConfig = schema.parse(process.env);
