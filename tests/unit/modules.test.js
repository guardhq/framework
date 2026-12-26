import { BotModule, DiscordStore, ModuleStore } from '../../build/index.js';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tick } from './helpers.js';

describe('bot modules', () => {
  function world() {
    const seen = [];
    const errors = [];
    const logger = { debug() {}, log() {}, error: (message) => errors.push(message) };
    const client = new EventEmitter();
    const ctx = { client, gateway: new DiscordStore(client, logger) };
    class Recorder extends BotModule {
      setup() { this.on('messageDelete', (message) => { seen.push(`${this.name} ${message}`); if (this.name === 'a') throw new Error('broken'); }); }
      onReady() { if (this.name === 'a') throw new Error('broken'); seen.push(`${this.name} ready`); }
      onShutdown() { seen.push(`${this.name} down`); }
    }
    const modules = new ModuleStore(logger);
    modules.register(new Recorder(ctx, 'a'), new Recorder(ctx, 'b'));
    return { client, ctx, modules, seen, errors };
  }

  it('runs every step, and one failing module does not stop the others', async () => {
    const { modules, seen, errors } = world();
    await modules.setup();
    await modules.ready();
    await modules.shutdown();
    assert.deepEqual(seen, ['b ready', 'b down', 'a down']);
    assert.deepEqual(errors, ['[a] Failed to get ready.']);
  });

  it('stops the start when a module fails to set up', async () => {
    const { ctx, modules, seen } = world();
    class Broken extends BotModule { setup() { throw new Error('no database'); } }
    class Later extends BotModule { onShutdown() { seen.push('later down'); } }
    modules.register(new Broken(ctx, 'broken'), new Later(ctx, 'later'));
    await assert.rejects(modules.setup(), /no database/);

    await modules.shutdown();
    assert.deepEqual(seen, ['b down', 'a down']);
  });

  it('passes events to every handler until it is paused', async () => {
    const { client, ctx, modules, seen, errors } = world();
    await modules.setup();
    client.emit('messageDelete', 'one');
    await tick();
    assert.deepEqual(seen, ['a one', 'b one']);
    assert.deepEqual(errors, ['[a] "messageDelete" handler failed.']);
    assert.equal(client.listenerCount('messageDelete'), 1);

    ctx.gateway.pause();
    client.emit('messageDelete', 'two');
    await tick();
    assert.equal(seen.length, 2);
  });
});
