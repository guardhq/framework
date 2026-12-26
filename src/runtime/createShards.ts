import { validateArray, validateDuration, validateOptions, validateRequired, validateType } from '../utils';
import { DEFAULT_SHUTDOWN_TIMEOUT_MS, manageProcess, RunLogger } from './process';
import { DiscordjsErrorCodes, Shard, ShardingManager } from 'discord.js';
import { FrameworkTypeError } from '../core/FrameworkError';
import { setTimeout as sleep } from 'node:timers/promises';
import { stat, writeFile } from 'node:fs/promises';
import { shardHealthFile } from './shards';
import { once } from 'node:events';


export interface CreateShardsOptions {
  /** The bot's entry file, which is started once per shard. Usually `__filename` or `import.meta.filename` */
  file: string;
  token: string;
  /** How many shards to start (defaults to `auto`, which asks Discord) */
  count?: number | 'auto';
  /** Which of them to start here, e.g. `[0, 1]`, to spread a bot over several machines. `count` is still the total (defaults to all) */
  shards?: readonly number[];
  /** A file to touch every 30 seconds while every shard keeps its own `shardHealthFile()` fresh, e.g. for a Docker `HEALTHCHECK` */
  healthFile?: string;
  /** How long (in ms) the shards can take to stop before they are killed (defaults to 10 seconds) */
  shutdownTimeoutMs?: number;
  /** How long (in ms) to wait between shards, and before restarting one. Discord allows one login every 5 seconds (defaults to 5500) */
  delayMs?: number;
  /** Where messages go (defaults to `console`) */
  logger?: RunLogger;
}

const MAX_RESTART_DELAY_MS = 5 * 60_000;
const HEALTH_INTERVAL_MS = 30_000;
const HEALTH_MAX_AGE_MS = 90_000;
const READY_TIMEOUT_MS = 5 * 60_000;
const STABLE_MS = 10 * 60_000;
const KILL_GRACE_MS = 2_000;


/** Runs the bot as one process per shard. Restarts a shard that crashes, and stops them all together */
export function createShards(options: CreateShardsOptions) {
  validateOptions(options);
  validateRequired(options.file, 'file');
  validateRequired(options.token, 'token');
  validateType(options.healthFile, 'healthFile', 'string');
  validateType(options.logger, 'logger', 'object');
  validateArray(options.shards, 'shards', { type: 'number' });
  if (options.shards && typeof options.count !== 'number') throw new FrameworkTypeError('InvalidType', 'count', 'number', typeof options.count);
  validateDuration(options.shutdownTimeoutMs, 'shutdownTimeoutMs');
  validateDuration(options.delayMs, 'delayMs');

  const { file, token, healthFile, count = 'auto', delayMs = 5_500, logger = console } = options;
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  let starting = true;
  let nextLogin = 0;

  const manager = new ShardingManager(file, {
    token,
    totalShards: count,
    shardList: options.shards,
    // discord.js restarts at once, and a shard that keeps crashing would use up the daily logins
    respawn: false,
    execArgv: process.execArgv,
  });
  const { stop, isStopping } = manageProcess(logger, stopShards, shutdownTimeoutMs + 2 * KILL_GRACE_MS);

  async function stopShards(reason: string) {
    const running = [...manager.shards.values()].flatMap(shard => shard.process ?? []);
    logger.log(`Stopping ${running.length} shard(s) (${reason})...`);
    const kill = setTimeout(() => running.forEach(child => child.kill('SIGKILL')), shutdownTimeoutMs + KILL_GRACE_MS);
    const exits = running.map(child => once(child, 'exit'));
    running.forEach(child => child.kill('SIGTERM'));
    await Promise.all(exits);
    clearTimeout(kill);
  }

  async function restart(shard: Shard) {
    const wait = nextLogin - Date.now();
    nextLogin = Math.max(nextLogin, Date.now()) + delayMs;
    if (wait > 0) await sleep(wait);
    if (isStopping()) return;
    try {
      await shard.spawn(READY_TIMEOUT_MS);
    } catch (error) {
      logger.error(`Shard ${shard.id} didn't start.`, error);
      // Its exit then plans the next try, like any other crash
      if (Reflect.get(Object(error), 'code') === DiscordjsErrorCodes.ShardingReadyTimeout) shard.process?.kill('SIGKILL');
    }
  }

  manager.on('shardCreate', (shard) => {
    if (isStopping()) throw new Error('The shards are stopping.');
    let readyAt = 0;
    let failures = 0;
    let up = false;

    shard.on('ready', () => {
      if (up) return;
      readyAt = Date.now();
      up = true;
      logger.log(`Shard ${shard.id} is connected.`);
    });

    shard.on('death', () => {
      if (isStopping() || !readyAt) return;
      failures = up && Date.now() - readyAt > STABLE_MS ? 0 : failures + 1;
      up = false;
      const delay = Math.min(delayMs * 2 ** Math.max(failures - 1, 0), MAX_RESTART_DELAY_MS);
      logger.error(`Shard ${shard.id} stopped, restarting it in ${Math.round(delay / 1000)}s.`);
      setTimeout(() => void restart(shard), delay);
    });
  });

  async function checkHealth(target: string) {
    const shards = [...manager.shards.values()].filter(shard => !starting || shard.ready);
    const written = await Promise.all(shards.map(shard => stat(shardHealthFile(target, shard.id)).then(stats => stats.mtimeMs)));
    if (written.length && written.every(time => Date.now() - time < HEALTH_MAX_AGE_MS)) await writeFile(target, `${Date.now()}\n`);
  }

  if (healthFile) {
    setInterval(() => {
      checkHealth(healthFile).catch((error: unknown) => logger.debug('Skipped the health file.', error));
    }, HEALTH_INTERVAL_MS);
  }

  manager.spawn({ delay: delayMs, timeout: READY_TIMEOUT_MS }).then((shards) => {
    starting = false;
    logger.log(`All ${shards.size} shard(s) are running.`);
  }).catch((error: unknown) => {
    if (isStopping()) return;
    logger.error('Failed to start.', error);
    void stop('startup failure', 1);
  });

  return { stop };
}
