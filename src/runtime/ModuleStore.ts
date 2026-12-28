import type { ManagedModule } from './BotModule';
import type { RunLogger } from './process';


/** Holds the bot's modules, and runs their steps in order */
export class ModuleStore {
  readonly #modules: ManagedModule[] = [];
  readonly #started: ManagedModule[] = [];
  readonly #logger: RunLogger;

  constructor(logger: RunLogger) {
    this.#logger = logger;
  }

  register(...modules: ManagedModule[]) {
    this.#modules.push(...modules);
  }

  async setup() {
    for (const module of this.#modules) {
      this.#started.push(module);
      await module.setup();
    }
    this.#logger.debug(`Set up ${this.#modules.length} module(s): ${this.#modules.map(module => module.name).join(', ')}`);
  }

  async ready() {
    await Promise.all(this.#modules.map(module => this.#attempt(module, 'get ready', () => module.onReady())));
  }

  async shutdown() {
    for (const module of this.#started.splice(0).reverse()) await this.#attempt(module, 'shut down', () => module.onShutdown());
  }

  async #attempt(module: ManagedModule, step: string, run: () => void | Promise<void>) {
    try {
      await run();
    } catch (error) {
      this.#logger.error(`[${module.name}] Failed to ${step}.`, error);
    }
  }
}
