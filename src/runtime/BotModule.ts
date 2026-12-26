import type { DiscordStore } from './DiscordStore';
import { Client, ClientEvents } from 'discord.js';


/** What every module gets. Extend it with your own services, like a database */
export interface ModuleContext {
  client: Client;
  gateway: DiscordStore;
}

/** A feature of the bot, like tickets or levels. Override the steps it needs */
export abstract class BotModule<Ctx extends ModuleContext = ModuleContext> {
  constructor(protected readonly ctx: Ctx, public readonly name: string) {}

  /** Runs before the bot logs in, in the order the modules were registered. An error here stops the start */
  setup(): void | Promise<void> {}

  /** Runs once the bot is connected */
  onReady(): void | Promise<void> {}

  /** Runs when the bot stops, in reverse order */
  onShutdown(): void | Promise<void> {}

  protected get client(): Client<true> {
    return this.ctx.client as Client<true>;
  }

  protected on<E extends keyof ClientEvents>(event: E, handler: (...args: ClientEvents[E]) => unknown) {
    this.ctx.gateway.subscribe(this.name, event, handler);
  }
}

export type ManagedModule = Pick<BotModule, 'name' | 'setup' | 'onReady' | 'onShutdown'>;
