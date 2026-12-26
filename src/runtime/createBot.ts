import { validateDuration, validateOptions, validateRequired, validateType } from '../utils';
import { DEFAULT_SHUTDOWN_TIMEOUT_MS, manageProcess, RunLogger } from './process';
import type { FrameworkClient } from '../core/FrameworkClient';
import { shardId } from './shards';


export interface CreateBotOptions {
  client: Pick<FrameworkClient, 'start' | 'destroy' | 'on'>;
  token: string;
  /** Runs before the client starts, e.g. to load fonts */
  beforeStart?: () => unknown;
  /** Replaces `client.destroy()` when the process stops, e.g. to also close a database */
  shutdown?: (reason: string) => unknown;
  /** How long (in ms) a shutdown can take before the process is forced to exit (defaults to 10 seconds) */
  shutdownTimeoutMs?: number;
  /** Where messages go (defaults to `console`) */
  logger?: RunLogger;
}

// A bad token, intents or shard setup
const FATAL_CLOSE_CODES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);


/** Starts the bot, and stops it cleanly on a signal, a crash or a connection Discord won't accept */
export function createBot(options: CreateBotOptions) {
  validateOptions(options);
  validateRequired(options.client, 'client');
  validateRequired(options.token, 'token');
  validateType(options.beforeStart, 'beforeStart', 'function');
  validateType(options.shutdown, 'shutdown', 'function');
  validateType(options.logger, 'logger', 'object');
  validateDuration(options.shutdownTimeoutMs, 'shutdownTimeoutMs');

  const { client, token, beforeStart, shutdown = () => client.destroy(), logger = console } = options;
  const { stop } = manageProcess(logger, shutdown, options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS);

  // Without its manager, a shard would keep running next to the ones a restart brings up
  if (shardId !== undefined) process.once('disconnect', () => void stop('shard manager gone', 1));

  client.on('shardDisconnect', (event, id) => {
    if (!FATAL_CLOSE_CODES.has(event.code)) return;
    logger.error(`Discord closed shard ${id} with code ${event.code}, which a reconnect can't fix.`);
    void stop('gateway closed', 1);
  });

  Promise.resolve()
    .then(() => beforeStart?.())
    .then(() => client.start(token))
    .catch((error: unknown) => {
      logger.error('Failed to start.', error);
      void stop('startup failure', 1);
    });

  return { stop };
}
