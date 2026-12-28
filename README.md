# @guardhq/framework
**A simple framework made for building Discord bots with discord.js.**

<div>
  <img src="https://readmebadges.netlify.app/badges/made-with-ts.svg" alt="Made with TypeScript" />
  <img src="https://readmebadges.netlify.app/badges/made-with-love.svg" alt="Made with love" />
</div>


## 📦 Installation
```bash
$ npm install @guardhq/framework discord.js # via npm
$ yarn add @guardhq/framework discord.js    # via yarn
$ pnpm add @guardhq/framework discord.js    # via pnpm
```
**Requirements:** Node.js 22.12 or newer and discord.js 14.29 or newer. <br/>
Previously published as [`@guardbot/framework`](https://www.npmjs.com/package/@guardbot/framework). Upgrading from 2.x? See the [changelog](./CHANGELOG.md#300).


## 🪴 Getting Started
```ts
import { FrameworkClient } from '@guardhq/framework';
import { GatewayIntentBits } from 'discord.js';

const client = new FrameworkClient({
  clientOptions: {
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  },
  rootDir: import.meta.dirname, // or `__dirname` in CommonJS
  prefix: '!',
  developers: ['YOUR_USER_ID'],
  registerCommands: { guilds: ['YOUR_DEV_GUILD_ID'] },
});

client.on('error', console.error);
client.start(process.env.DISCORD_TOKEN!);
```

These folders are loaded from `rootDir` in this order. You only need the ones you use, and they can have subfolders.
```bash
src/
├── extensions/      # Methods and properties added to discord.js classes
├── listeners/       # Client event listeners
├── autocompleters/  # Autocomplete for slash command options
├── components/      # Buttons, select menus, and modals
├── commands/        # Slash, context menu, and message commands
└── index.ts
```


## 📌 Commands
```ts
import { SlashCommand } from '@guardhq/framework';

export default SlashCommand({
  name: 'echo',
  description: 'Repeats your text',
  cooldown: 5000,
  options: (builder) => builder
    .addStringOption(option => option.setName('text').setDescription('Text to repeat').setRequired(true)),

  async execute(client, interaction) {
    await interaction.reply(interaction.options.getString('text', true));
  },
});
```
Commands only work in servers by default, so `interaction.guild` is always there. To allow DMs or user installs, set `commandContexts: ['Guild', 'BotDM']` or `integrationTypes: ['GuildInstall', 'UserInstall']`, and check `interaction.inCachedGuild()` before using the guild.


### Subcommands
Subcommands can each have their own handler. Grouped subcommands include the group name, such as `'roles add'`. Subcommands without a handler run `execute`.
```ts
export default SlashCommand({
  name: 'tag',
  description: 'Manage tags',
  options: (builder) => builder
    .addSubcommand(sub => sub.setName('add').setDescription('Add a tag'))
    .addSubcommand(sub => sub.setName('remove').setDescription('Remove a tag')),

  subcommands: {
    async add(client, interaction) { /* ... */ },
    async remove(client, interaction) { /* ... */ },
  },
});
```


### Message Commands
```ts
import { MessageCommand } from '@guardhq/framework';

export default MessageCommand({
  name: 'say',
  description: 'Repeats your message',
  aliases: ['echo'],
  quotedArgs: true, // `!say "two words" three` gives ['two words', 'three']

  async execute(client, message, args) {
    await message.reply(args.join(' ') || 'Say something!');
  },
});
```


### Context Menu Commands
```ts
import { ContextCommand } from '@guardhq/framework';

export default ContextCommand({
  name: 'Avatar',
  commandType: 'ContextUser', // or 'ContextMessage'

  async execute(client, interaction) {
    await interaction.reply(interaction.targetUser.displayAvatarURL());
  },
});
```
Each command gets a `category` from its folder, such as `'moderation'` for `commands/moderation/ban.ts`.

With `registerCommands`, application commands are registered once the client is ready. You can also register them manually:
```ts
await client.commandsModule.publishGlobal();
await client.commandsModule.publishGuilds(['GUILD_ID']); // Throws if any guild fails
```


## 📌 Components
```ts
import { Component } from '@guardhq/framework';
import { MessageFlags } from 'discord.js';

export default Component({
  type: 'Button',  // or 'SelectMenu', 'MenuActionItem', 'ModalSubmit', or an array of types
  customId: /^ticket-close:(\d+)$/,

  async execute(client, interaction, match) {
    await interaction.reply({ content: `Closing ticket #${match?.[1]}`, flags: MessageFlags.Ephemeral });
  },
});
```
`MenuActionItem` runs when someone picks an item in an overflow menu. <br/>
Exact IDs are checked before regular expressions. Components only work in servers by default, so set `guildOnly: false` to use them in DMs. <br/>
Like commands, components can have a `cooldown` and go through your middleware. Cooldowns are per user, and shared by every message the component is on.

Set `idle` to close a message once nobody has used it for a while. This keeps working after a restart.
```ts
idle: {
  timeout: 5 * 60_000,
  onIdle: (interaction) => interaction.editReply({ components: [] }),
},
```
The timer restarts on every click, so reply to clicks with `interaction.update()` if `onIdle` uses `editReply()`.  <br/>
To also close messages that nobody clicks, start the timer from the command that sent them with `client.componentsModule.trackIdle(message.id, interaction, idle)`, and stop it with `cancelIdle(message.id)`.


## 📌 Listeners and Autocompleters
```ts
import { Listener } from '@guardhq/framework';

export default Listener({
  name: 'clientReady',
  once: true,

  execute(client) {
    console.log(`Logged in as ${client.user.tag}`);
  },
});
```
To listen for the same event in several files, give each one an `id`, such as `id: 'logs'`.

### Autocompleters
An autocompleter answers every slash command option with the same `name`. Use `commands` to limit it to certain commands.
```ts
import { Autocompleter } from '@guardhq/framework';

export default Autocompleter({
  name: 'reason',
  commands: ['ban', 'kick'],

  async execute(client, interaction, command, value) {
    await interaction.respond([{ name: value, value }]);
  },
});
```
Several autocompleters can share an option name. The one made for the command is picked first, then one without `commands`, then the command's own `autocomplete`.


## 🧩 Extensions
Extensions add methods, getters, and default values to any class, and the types come from your code.
```ts
// src/extensions/Guild.ts
import { Extension, ExtensionMembers } from '@guardhq/framework';
import { Guild } from 'discord.js';

export const GuildExtension = Extension(Guild, {
  get isLarge(): boolean {
    return this.memberCount > 1000;
  },
});

declare module 'discord.js' {
  interface Guild extends ExtensionMembers<typeof GuildExtension> {}
}
```
Give getters and methods a return type, as TypeScript can't infer it when they use `this`. Replacing an existing member throws unless you pass `{ override: true }`.


### Custom Client Types
To type every handler's `client` as your own client class, register it:
```ts
export class BotClient<Ready extends boolean = boolean> extends FrameworkClient<Ready> {
  public database = new Database();
}

declare module '@guardhq/framework' {
  interface Register {
    client: BotClient<true>;
  }
}
```


## 🎐 Hooks and Events
```ts
const client = new FrameworkClient({
  // ...
  hooks: {
    middleware: [async (context, source) => !(await isBlacklisted(context))], // Return false to stop it
    onCooldown: (context, source, expiresAt) => { /* ... */ },
    onMemberPermissions: (message, command, missing) => { /* ... */ },
    onClientPermissions: (context, command, missing) => { /* ... */ },
    onGuildOnly: (interaction, source) => { /* ... */ },
    onExpired: (interaction) => { /* ... */ },
    onError: (context, error, source) => { /* ... */ },
  },
});

client.commandsModule.on('error', ({ command, error, duration }) => {
  console.error(`${command.id} failed after ${duration}ms`, error);
});
```
Before `execute` runs, commands and components go through middleware, then permission checks (commands only), then cooldowns. <br/>
`onExpired` runs for buttons, menus and modals that no component matches and no collector takes, such as those on old messages. <br/>
A middleware that stops an interaction should reply to it. `await reply(context, 'You are blacklisted.')` works for both messages and interactions, and replies to interactions ephemerally. For newer components, like containers, add `flags: MessageFlags.IsComponentsV2`.

The command, component, and autocompleter modules emit `execute`, `success`, `error`, and `unknown` events. The `success` and `error` events include a `duration`. <br/>
The client's `debug` event logs what gets loaded, prefixed with `[Framework]`.

### Error Handling
Errors in your code won't crash the bot. If a command or component throws, the error goes to its module's `error` event and the user gets an ephemeral "Something went wrong" reply. Set `onError` to send your own reply instead.

Other errors go to the client's `error` event, or to the console if nothing listens for it. <br/>
Errors thrown by the framework itself are `FrameworkError`s and have a `code`.


## 🔄 Hot Reloading
```ts
await client.commandsModule.reload('Slash:ping'); // Keeps the old version if the new one fails to load
client.commandsModule.unload('Message:ping');
```
With `watch: true`, files reload as you save them. Changed application commands are registered again to `registerCommands.guilds` a minute after your last change, so you don't hit Discord's rate limits.
Only use watch mode in development, since every reload keeps the old file in memory.


## 🧩 Bot Modules
Commands and listeners are enough for most bots. For bigger features with their own state, like tickets or levels, use a `BotModule`:
```ts
import { BotModule, DiscordStore, ModuleStore } from '@guardhq/framework';

class TicketsModule extends BotModule {
  setup() {
    this.on('channelDelete', (channel) => { /* ... */ });
  }
  async onShutdown() { /* ... */ }
}

const ctx = { client, gateway: new DiscordStore(client, console) }; // Add your own services, like a database
const modules = new ModuleStore(console);
modules.register(new TicketsModule(ctx, 'tickets'));

await modules.setup();     // Before the bot logs in
await modules.ready();     // Once it's connected
await modules.shutdown();  // When it stops, in reverse order
```
A handler or step that throws is logged and doesn't stop the other modules. Only an error in `setup` is thrown, so the bot doesn't start half-ready.


## 🧱 Sharding
Internal sharding (`shards: 'auto'`) needs no changes. To give every shard its own process, use `createShards` in your entry file. It starts that same file once per shard, where `createBot` starts the bot:
```ts
import { createBot, createShards, shardId } from '@guardhq/framework';

const token = process.env.DISCORD_TOKEN!;

if (shardId === undefined) createShards({ token, file: import.meta.filename }); // or `__filename` in CommonJS
else createBot({ token, client: new FrameworkClient({ /* ... */ }) });
```
A shard that crashes is restarted, waiting longer each time, and they all stop together. `count` sets how many to start, and by default Discord decides.

Each shard only sees its own servers. Use `onEveryShard` to reach the others, and `shardOf(guildId, shardCount)` to find the shard of a server:
```ts
const counts = await onEveryShard(client, (shard) => shard.guilds.cache.size);
const servers = counts.reduce((total, count) => total + count, 0);
```
The function is sent to the other processes as text, so it can only use its arguments. Pass values as the third argument.

### Several Machines
If a bot outgrows one machine, start it on each one with the same total `count` and different `shards`:
```ts
createShards({ token, file: import.meta.filename, count: 20, shards: [0, 1, 2, 3, 4] });
```
- Never run the same shard twice, or its servers get every reply twice.
- Start the machines one after another, as Discord limits how quickly shards can log in.
- `onEveryShard` and `client.broadcastReload` only reach the shards on the same machine.

### Good to Know
When using `createShards`, `ShardingManager` or `discord-hybrid-sharding`:
- Commands are registered only by the process handling shard 0. Use `client.isPrimaryShard` for tasks that should run only once.
- `client.broadcastReload('commands', 'Slash:ping')` reloads a component in every process.
- Cooldowns are kept per process unless you pass a shared `cooldownStore`, such as one backed by Redis.
  ```ts
  const cooldownStore: CooldownStore = {
    async acquire(id, userId, duration) {
      const key = `cooldown:${id}:${userId}`;
      const started = await redis.set(key, Date.now() + duration, { condition: 'NX', expiration: { type: 'PX', value: duration } });
      return started ? null : Number(await redis.get(key)) || null; // `null` lets the command run
    },
  };
  ```


## 🚀 Production and Shutdown
Set `rootDir` with `import.meta.dirname` or `__dirname` in your entry file, so the compiled build loads the compiled files. Keep `watch` off and listen for the client's `error` event.

`createBot` starts the client and handles the rest of the process. It calls `client.destroy()` and exits on `SIGINT`, `SIGTERM`, an uncaught exception, or a connection Discord won't accept, like one with a bad token. Unhandled rejections are only logged.
```ts
createBot({
  client,
  token: process.env.DISCORD_TOKEN!,
  shutdown: async () => { // Replaces `client.destroy()`
    await client.destroy();
    await database.disconnect();
  },
});
```
Without `createBot`, call `client.destroy()` yourself when shutting down. This also stops the framework's timers.

For a Docker `HEALTHCHECK` with shards, have each shard write `shardHealthFile(file)` while it's healthy and pass `healthFile: file` to `createShards`. It touches `file` only while every shard is healthy.


## 📘 Options

### Client
| Option | Default | Description |
| :---: | :---: | --- |
| `clientOptions` | *required* | The discord.js `ClientOptions`. |
| `rootDir` | *required* | The folder containing your component folders. |
| `commandsDir`, `listenersDir`, … | `'commands'`, `'listeners'`, … | Folder names, relative to `rootDir`. |
| `prefix` | `'!'` | Message command prefix. Use `''` to only allow mentions. |
| `developers` | `[]` | User ids allowed to use `devOnly` commands. |
| `registerCommands` |  | `{ guilds?: string[]; global?: boolean }` configuration. |
| `cooldownStore` | In memory | Where cooldowns are stored. |
| `hooks` |  | Middleware and custom replies. |
| `watch` | `false` | Reloads files when they change. |

### createBot and createShards
| Option | For | Default | Description |
| :---: | :---: | :---: | --- |
| `token` | Both | *required* | The bot token. |
| `logger` | Both | `console` | Anything with `debug`, `log` and `error`, and optionally `flush`. |
| `shutdownTimeoutMs` | Both | `10000` | How long a shutdown can take before it's forced. |
| `client` | `createBot` | *required* | The client to start. |
| `beforeStart` | `createBot` |  | Runs before the client starts. |
| `shutdown` | `createBot` | `client.destroy()` | Runs when the process stops. |
| `file` | `createShards` | *required* | The entry file to start for each shard. |
| `count` | `createShards` | `'auto'` | How many shards the bot has in total. |
| `shards` | `createShards` | All | Which shards to start on this machine. Needs a `count`. |
| `healthFile` | `createShards` |  | A file to touch while every shard is healthy. |
| `delayMs` | `createShards` | `5500` | The wait between shards, and before restarting one. |

### Commands
| Option | Commands | Description |
| :---: | :---: | --- |
| `cooldown` | All | Cooldown per user, in milliseconds. |
| `memberPermissions` | All | Permissions the user needs. Discord enforces these for slash and context commands. |
| `clientPermissions` | All | Permissions the bot needs to run the command. |
| `disabled` | All | Skips loading the command. |
| `category` | All | Defaults to the command's top folder. |
| `commandScope` | Slash, context | Registers it as both a guild and global command (`'default'`), or only `'guild'` or `'global'`. |
| `commandContexts` | Slash, context | `'Guild'` (**default**), `'BotDM'`, and `'PrivateChannel'`. |
| `integrationTypes` | Slash, context | `'GuildInstall'` (**default**) and `'UserInstall'`. |
| `nsfw` | Slash, context | Only shows the command in age-restricted channels. |
| `nameLocalizations`, `descriptionLocalizations` | Slash, context | The name and description in other languages. |
| `options`, `autocomplete` | Slash | The command's options and a fallback autocomplete handler. |
| `subcommands` | Slash | A handler for each subcommand. `execute` is optional when this is set. |
| `aliases`, `usage`, `devOnly`, `quotedArgs` | Message | Other names, a usage text for help commands, and the options shown above. |
| `contexts` | Message | `'Guild'` (**default**) and `'BotDM'`. |

### Components
| Option | Default | Description |
| :---: | :---: | --- |
| `type` | *required* | `'Button'`, `'SelectMenu'`, `'MenuActionItem'`, `'ModalSubmit'`, or an array of them. |
| `customId` | *required* | A string to match exactly, or a regular expression. |
| `guildOnly` | `true` | Whether it only works in servers the bot is in. |
| `cooldown` |  | Cooldown per user, in milliseconds. |
| `idle` |  | `{ timeout, onIdle }`, to close messages nobody uses. |
| `disabled` | `false` | Skips loading the component. |


## 🪴 Support
[![Discord](https://discordwidgets.vercel.app/widgets/invite/vamQMmYBNN?theme=dark)](https://discord.gg/invite/vamQMmYBNN)

Found a bug or want to contribute? See the [contributing guide](./.github/CONTRIBUTING.md). <br/>
Security issues should be reported through the [security policy](./.github/SECURITY.md).
