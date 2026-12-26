import { FrameworkError } from '../core/FrameworkError';
import { Client, Serialized } from 'discord.js';


const BROADCAST_TIMEOUT_MS = 10_000;
const envShard = process.env.SHARDING_MANAGER ? process.env.SHARDS : undefined;

/** The shard this process runs, or `undefined` when it wasn't started by `createShards` or a `ShardingManager` */
export const shardId = envShard && /^\d+$/.test(envShard) ? Number(envShard) : undefined;

/** The shard that gets a guild's events */
export function shardOf(guildId: string, shardCount: number): number {
  return /^\d+$/.test(guildId) ? Number((BigInt(guildId) >> 22n) % BigInt(shardCount)) : 0;
}

/** Where a shard writes its own health file, so shards don't hide each other's problems. Returns `file` as it is without shards */
export function shardHealthFile(file: string, id: number | undefined = shardId): string {
  return id === undefined ? file : `${file}-shard-${id}`;
}

interface ShardBroadcaster {
  broadcastEval<Result, Context, C extends Client>(
    run: (client: C, context: Serialized<Context>) => Result, options: { context: Context },
  ): Promise<Serialized<Awaited<Result>>[]>;
}

export function getBroadcaster(client: Client): ShardBroadcaster | null {
  return (Reflect.get(client, 'cluster') ?? client.shard ?? null) as ShardBroadcaster | null;
}

/**
 * Runs a function on every shard and returns each result. Without shards, it only runs here.
 * It is sent to the other processes as text, so it can only use its arguments. Rejects while shards are still starting.
 */
export async function onEveryShard<Result, Context = undefined>(
  client: Client, run: (client: Client, context: Serialized<Context>) => Result, context?: Context,
): Promise<Serialized<Awaited<Result>>[]> {
  const broadcaster = getBroadcaster(client);
  if (!broadcaster) return [await run(client, context as Serialized<Context>) as Serialized<Awaited<Result>>];

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new FrameworkError('ShardTimeout', BROADCAST_TIMEOUT_MS)), BROADCAST_TIMEOUT_MS);
  });
  try {
    return await Promise.race([broadcaster.broadcastEval(run, { context: context as Context }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
