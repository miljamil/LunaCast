import pino from 'pino';
import { config } from './config';

export const logger = pino({
  level: config.LOG_LEVEL,
  transport:
    process.env.NODE_ENV === 'production'
      ? undefined
      : {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:standard' },
        },
  redact: {
    // Never let a stream key hit the log stream.
    paths: ['streamKey', '*.streamKey', 'rtmpsUrl', '*.rtmpsUrl'],
    censor: '[redacted]',
  },
});
