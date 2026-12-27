import { createRoot, createClient, fakeInteraction, fakeMessage, tick } from './helpers.js';
import { describe, it, before, after } from 'node:test';
import { InteractionType, Message } from 'discord.js';
import { reply } from '../../build/index.js';
import assert from 'node:assert/strict';


describe('messages', () => {
  let root;
  let client;
  let alive;
  before(() => {
    alive = setInterval(() => {}, 1_000); // discord.js's timers don't keep Node 22 running
    root = createRoot('messages');
    client = createClient(root.rootDir, { prefix: '?', developers: ['200'] });
  });
  after(() => {
    clearInterval(alive);
    root.cleanup();
  });

  const createMessage = (authorId, overrides = {}) => Object.create(Message.prototype, Object.getOwnPropertyDescriptors({
    client, id: '1', channelId: '5', guildId: null, content: 'hi', author: { id: authorId }, channel: { id: '5', client }, ...overrides,
  }));
  const createModalSubmit = (userId) => fakeInteraction('modal', {
    type: InteractionType.ModalSubmit, id: userId, customId: 'form', message: { id: '1' }, channelId: '5', guildId: null, user: { id: userId },
  });

  it('know the prefix and the developers', () => {
    assert.equal(createMessage('200').prefix, '?');
    assert.equal(createMessage('200').isDeveloper(), true);
    assert.equal(createMessage('300').isDeveloper(), false);
  });

  it('wait for the next message of the same author', async () => {
    let deleted = false;
    const response = createMessage('200').awaitMemberResponse({ deleteMessage: true });
    client.emit('messageCreate', createMessage('300'));
    const answer = createMessage('200', { id: '2', delete: async () => { deleted = true; } });
    client.emit('messageCreate', answer);
    assert.equal(await response, answer);
    assert.equal(deleted, true);
  });

  it('reject when nobody answers in time', async () => {
    await assert.rejects(createMessage('200').awaitMemberResponse({ time: 10 }), /time/);
    await assert.rejects(createMessage('200').awaitModalSubmitComponent({ time: 10 }), /time/);
    await assert.rejects(createMessage('200', { channel: null }).awaitMemberResponse(), /Channel not available/);
  });

  it('wait for a modal opened from them', async () => {
    const message = createMessage('200');
    const submit = message.awaitModalSubmitComponent();
    const collector = message.createModalSubmitCollector({ max: 2 });
    client.emit('interactionCreate', createModalSubmit('300'));
    client.emit('interactionCreate', createModalSubmit('200'));
    assert.equal((await submit).user.id, '200');
    await tick();
    assert.equal(collector.collected.size, 2);
  });
});


describe('reply()', () => {
  const IsComponentsV2 = 1 << 15;

  it('answers interactions ephemerally, and keeps the flag for newer components', async () => {
    const interaction = fakeInteraction('slash');
    await reply(interaction, 'hi');
    await reply(interaction, { components: [], flags: IsComponentsV2 });
    assert.deepEqual(interaction.replies, [{ content: 'hi', flags: 64 }, { components: [], flags: 64 | IsComponentsV2 }]);
  });

  it('edits the reply of a deferred command, and answers messages', async () => {
    const deferred = fakeInteraction('slash', { deferred: true });
    await reply(deferred, 'done');
    assert.deepEqual([deferred.edits, deferred.replies], [[{ content: 'done' }], []]);

    const sent = [];
    await reply(fakeMessage('hi', { reply: async (options) => sent.push(options) }), 'hello');
    assert.deepEqual(sent, [{ content: 'hello' }]);
  });
});
