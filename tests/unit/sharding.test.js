import { createBot, createShards, FrameworkError, MemoryCooldownStore, onEveryShard, shardHealthFile, shardId, shardOf } from '../../build/index.js';
import { createRoot, createClient, fakeMessage, sleep, tick } from './helpers.js';
import { describe, it, before, after, beforeEach } from 'node:test';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';

const fakeShardUtil = (clients) => ({
  broadcastEval: (script, { context }) => Promise.all(clients.map(c => new Function(`return (${script})`)()(c, JSON.parse(JSON.stringify(context))))),
});

describe('sharding', () => {
  let root;
  const createShardClient = (options) => createClient(root.rootDir, options);
  const writeCommand = (description) => root.write(
    'commands/temp.js',
    `export default framework.MessageCommand({ name: 'temp', description: ${JSON.stringify(description)}, contexts: ['BotDM'], cooldown: 60000, execute: () => { calls.push('temp'); } });`,
  );

  before(() => {
    root = createRoot('sharding');
    writeCommand('v1');
  });
  after(() => root.cleanup());
  beforeEach(() => { globalThis.calls = []; });

  it('only registers commands on the process that handles shard 0', () => {
    const registered = [];
    for (const shards of [[0], [1], [2, 3], undefined]) {
      const client = createShardClient({ registerCommands: { guilds: ['1'] }, clientOptions: shards ? { shards } : {} });
      client.commandsModule.publishGuilds = async () => { registered.push(shards); };
      client.emit('clientReady', client);
    }
    assert.deepEqual(registered, [[0], undefined]);
  });

  it('reloads a component on every shard', async () => {
    const shards = [createShardClient(), createShardClient()];
    await Promise.all(shards.map(c => c.init()));
    shards.forEach(c => { c.shard = fakeShardUtil(shards); });

    writeCommand('v2');
    await shards[0].broadcastReload('commands', 'Message:temp');
    assert.deepEqual(shards.map(c => c.commands.get('Message:temp').description), ['v2', 'v2']);
  });

  it('reports shards that failed to reload', async () => {
    const shards = [createShardClient(), createShardClient()];
    await Promise.all(shards.map(c => c.init()));
    shards.forEach(c => { c.shard = fakeShardUtil(shards); });
    shards[1].commandsModule.unload('Message:temp');

    await assert.rejects(shards[0].broadcastReload('commands', 'Message:temp'), (error) => error instanceof FrameworkError && error.code === 'ShardReload' && error.message.includes('1/2'));
  });

  it('reloads locally when not process-sharded', async () => {
    const client = createShardClient();
    await client.init();
    writeCommand('v3');
    await client.broadcastReload('commands', 'Message:temp');
    assert.equal(client.commands.get('Message:temp').description, 'v3');
  });

  it('uses a custom cooldown store shared between shards', async () => {
    const shared = new Map();
    const cooldownStore = {
      acquire(commandId, userId, duration) {
        const key = `${commandId}:${userId}`;
        if ((shared.get(key) ?? 0) > Date.now()) return shared.get(key);
        shared.set(key, Date.now() + duration);
        return null;
      },
    };
    const shards = [createShardClient({ cooldownStore }), createShardClient({ cooldownStore })];
    await Promise.all(shards.map(c => c.init()));

    shards[0].emit('messageCreate', fakeMessage('!temp'));
    await tick();
    shards[1].emit('messageCreate', fakeMessage('!temp'));
    await tick();
    assert.deepEqual(calls, ['temp']);
  });

  it('still runs commands when the cooldown store fails', async () => {
    const client = createShardClient({ cooldownStore: { acquire: async () => { throw new Error('redis down'); } } });
    await client.init();
    const errors = [];
    client.on('error', (error) => errors.push(error.message));

    client.emit('messageCreate', fakeMessage('!temp'));
    await tick();
    assert.deepEqual(calls, ['temp']);
    assert.deepEqual(errors, ['redis down']);
  });

  it('rejects an invalid cooldown store', () => {
    assert.throws(() => createShardClient({ cooldownStore: {} }), (error) => error.code === 'InvalidType');
  });

  it('enforces in-memory cooldowns longer than a timer can wait', async () => {
    const store = new MemoryCooldownStore();
    const month = 30 * 24 * 60 * 60 * 1000;
    assert.equal(store.acquire('Slash:daily', '200', month), null);
    await sleep(20);
    assert.ok(store.acquire('Slash:daily', '200', month) > Date.now());
  });
});

describe('running shards', () => {
  const BOT = path.resolve(import.meta.dirname, '../fixtures/sharded-bot.js');

  function startBot(t, env = {}) {
    const bot = spawn(process.execPath, [BOT], { env: { ...process.env, ...env } });
    t.after(() => bot.kill('SIGKILL'));
    let output = '';
    const waiting = new Set();
    for (const stream of [bot.stdout, bot.stderr]) {
      stream.on('data', (data) => {
        output += data;
        waiting.forEach(check => check());
      });
    }
    const seen = (pattern) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Never saw ${pattern} in:\n${output}`)), 15_000);
      const check = () => {
        const match = pattern.exec(output);
        if (!match) return;
        clearTimeout(timer);
        waiting.delete(check);
        resolve(match);
      };
      waiting.add(check);
      check();
    });
    return { bot, seen, exit: new Promise(resolve => bot.once('exit', resolve)) };
  }

  it('starts every shard, reaches all of them, restarts a crashed one, and stops them together', async (t) => {
    const { bot, seen, exit } = startBot(t);
    await seen(/All 2 shard\(s\) are running/);
    assert.equal((await seen(/counts 0 (.+)/))[1], '11,12');
    const [, pid] = await seen(/up 1 (\d+)/);
    process.kill(Number(pid), 'SIGKILL');
    await seen(/Shard 1 stopped, restarting/);
    await seen(new RegExp(`up 1 (?!${pid}\\b)\\d+`));
    bot.kill('SIGTERM');
    assert.equal(await exit, 0);
    await seen(/bye 0/);
    await seen(/bye 1/);
  });

  it('stops the shards when their manager is killed', async (t) => {
    const { bot, seen } = startBot(t);
    await seen(/All 2 shard/);
    bot.kill('SIGKILL');
    await seen(/bye 0 shard manager gone/);
    await seen(/bye 1 shard manager gone/);
  });

  it("exits with an error when a shard can't start", async (t) => {
    const { seen, exit } = startBot(t, { FAIL_SHARD: '1' });
    assert.equal(await exit, 1);
    await seen(/bye 0/);
  });

  it('stops on a close code that a reconnect cannot fix', async (t) => {
    const { seen, exit } = startBot(t, { SINGLE: '1', CLOSE_CODE: '4004' });
    await seen(/bye undefined gateway closed/);
    assert.equal(await exit, 1);
  });

  it('stops on an uncaught exception', async (t) => {
    const { seen, exit } = startBot(t, { SINGLE: '1', CRASH: '1' });
    await seen(/bye undefined uncaught exception/);
    assert.equal(await exit, 1);
  });

  it('starts only the shards meant for this machine', async (t) => {
    const { seen } = startBot(t, { ONLY: '1' });
    await seen(/All 1 shard\(s\) are running/);
    assert.equal((await seen(/counts 1 (.+)/))[1], '12');
  });

  it('waits between shards that crashed together, as Discord limits logins', async (t) => {
    const { seen } = startBot(t, { DELAY: '1500' });
    const pids = [];
    for (const id of [0, 1]) pids.push(Number((await seen(new RegExp(`up ${id} (\\d+)`)))[1]));
    await seen(/All 2 shard/);
    pids.forEach(pid => process.kill(pid, 'SIGKILL'));
    const restarted = await Promise.all(pids.map((pid, id) => seen(new RegExp(`up ${id} (?!${pid}\\b)\\d+`)).then(() => Date.now())));
    assert.ok(Math.abs(restarted[0] - restarted[1]) > 1000, `restarted ${restarted[0] - restarted[1]} ms apart`);
  });

  it('runs only here without shards', async () => {
    assert.equal(shardId, undefined);
    assert.equal(shardHealthFile('/tmp/health'), '/tmp/health');
    assert.equal(shardHealthFile('/tmp/health', 0), '/tmp/health-shard-0');
    assert.deepEqual(await onEveryShard({ shard: null, size: 2 }, (client, by) => client.size * by, 3), [6]);
  });

  it('finds the shard of a guild like Discord does', () => {
    assert.equal(shardOf('197038439483310086', 1), 0);
    assert.equal(shardOf('197038439483310086', 16), Number((197038439483310086n >> 22n) % 16n));
    assert.equal(shardOf('not-a-guild', 4), 0);
  });

  it('rejects missing options', () => {
    assert.throws(() => createShards({ token: 'x' }), (error) => error.code === 'InvalidOption');
    assert.throws(() => createBot({ client: {} }), (error) => error.code === 'InvalidOption');
    assert.throws(() => createShards({ token: 'x', file: 'x', shards: [0] }), (error) => error.code === 'InvalidType');
  });
});
