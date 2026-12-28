import { Client, ClientEvents } from 'discord.js';
import type { RunLogger } from './process';


interface Subscription {
  owner: string;
  handler: (...args: never[]) => unknown;
}

/** Holds the handlers for Discord's events. One that throws doesn't stop the others, and `pause()` stops them all, e.g. for a shutdown */
export class DiscordStore {
  readonly #subscriptions = new Map<keyof ClientEvents, Subscription[]>();
  readonly #client: Client;
  readonly #logger: Pick<RunLogger, 'error'>;
  #paused = false;

  constructor(client: Client, logger: Pick<RunLogger, 'error'>) {
    this.#client = client;
    this.#logger = logger;
  }

  /** @param owner Who the handler belongs to, for the error message */
  subscribe<E extends keyof ClientEvents>(owner: string, event: E, handler: (...args: ClientEvents[E]) => unknown) {
    let subscriptions = this.#subscriptions.get(event);
    if (!subscriptions) {
      this.#subscriptions.set(event, subscriptions = []);
      this.#client.on(event, (...args: ClientEvents[E]) => this.#dispatch(event, args));
    }
    subscriptions.push({ owner, handler });
  }

  pause() {
    this.#paused = true;
  }

  #dispatch<E extends keyof ClientEvents>(event: E, args: ClientEvents[E]) {
    if (this.#paused) return;
    for (const { owner, handler } of this.#subscriptions.get(event) ?? []) {
      Promise.resolve()
        .then(() => handler(...args as never[]))
        .catch((error: unknown) => this.#logger.error(`[${owner}] "${event}" handler failed.`, error));
    }
  }
}
