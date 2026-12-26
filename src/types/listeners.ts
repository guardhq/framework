import { ClientEvents } from 'discord.js';


export interface ListenerOptions<T extends keyof ClientEvents = keyof ClientEvents> {
  /** The client event to listen for */
  name: T;
  /** Tells listeners for the same event apart. Only one of them can go without it */
  id?: string;
  /** Whether to run only the first time */
  once?: boolean;
  /** Whether to skip loading it */
  disabled?: boolean;
  execute: (...args: ClientEvents[T]) => unknown;
}

interface BaseListenerMeta {
  id: string;
  filepath: string;
}

export interface FrameworkListener<T extends keyof ClientEvents = keyof ClientEvents> extends BaseListenerMeta {
  name: T;
  once: boolean;
  disabled: boolean;
  execute: (...args: ClientEvents[T]) => unknown;
}
