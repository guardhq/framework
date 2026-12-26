import { AutocompleteInteraction, CacheType } from 'discord.js';
import { FrameworkSlashCommand } from './commands';
import { RegisteredClient } from './register';


export type GuildOnlyCacheType<G extends boolean> = G extends false ? CacheType : 'cached';

export interface AutocompleterOptions<G extends boolean = true> {
  /** The name of the option it answers */
  name: string;
  /** Whether to skip loading it */
  disabled?: boolean;
  /** The slash commands it is for (defaults to all) */
  commands?: string[];
  /** Whether to only answer in guilds the bot is in (defaults to `true`) */
  guildOnly?: G;
  execute: (
    client: RegisteredClient, interaction: AutocompleteInteraction<GuildOnlyCacheType<G>>, command: FrameworkSlashCommand, value: string
  ) => unknown;
}


export interface FrameworkAutocompleter<G extends boolean = boolean> extends AutocompleterOptions<G> {
  id: string;
  filepath: string;
  disabled: boolean;
  guildOnly: G;
}


interface AutocompleterRun {
  command: FrameworkSlashCommand;
  interaction: AutocompleteInteraction;
  autocompleter: FrameworkAutocompleter | undefined;
}

export type AutocompleterEvents = {
  /** Emitted when an autocompleter starts running */
  execute: [context: AutocompleterRun];
  /** Emitted when it finishes, with how long it took in ms */
  success: [context: AutocompleterRun & { duration: number }];
  /** Emitted when it throws */
  error: [context: AutocompleterRun & { error: unknown; duration: number }];
  /** Emitted when nothing can answer the interaction */
  unknown: [interaction: AutocompleteInteraction];
};
