// A bot without Discord: real shard processes, and a client that says it's ready without logging in
import { createBot, createShards, onEveryShard, shardId } from '../../build/index.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from 'discord.js';


const { SINGLE, FAIL_SHARD, CLOSE_CODE, CRASH, ONLY, DELAY } = process.env;
const options = { token: 'x', shutdownTimeoutMs: 2_000 };

if (shardId === undefined && !SINGLE) createShards({ ...options, file: import.meta.filename, count: 2, shards: ONLY ? [Number(ONLY)] : undefined, delayMs: Number(DELAY ?? 100) });
else {
  const client = new Client({ intents: [] });
  for (let i = 0; i <= shardId; i++) client.guilds.cache.set(`${shardId}${i}`, {});

  client.start = async () => {
    if (FAIL_SHARD === String(shardId)) throw new Error('broken');
    if (CRASH) setTimeout(() => { throw new Error('crashed'); });
    if (CLOSE_CODE) client.emit('shardDisconnect', { code: Number(CLOSE_CODE) }, 0);
    client.emit('shardReady', shardId);
    console.log(`up ${shardId} ${process.pid}`);
    for (;;) {
      const counts = await onEveryShard(client, (shard, extra) => shard.guilds.cache.size + extra, 10).catch(() => null);
      if (counts) return console.log(`counts ${shardId} ${counts}`);
      await sleep(50);
    }
  };
  setInterval(() => {}, 1_000);
  createBot({ ...options, client, shutdown: (reason) => console.log(`bye ${shardId} ${reason}`) });
}
