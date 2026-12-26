import { CollectedInteraction, Interaction, InteractionCollector } from 'discord.js';


const collected = new WeakSet<Interaction>();
let tracking = false;

/** discord.js doesn't say which interactions a collector took, so this notes them as they are collected */
export function trackCollectors() {
  if (tracking) return;
  tracking = true;
  const { emit } = InteractionCollector.prototype;
  InteractionCollector.prototype.emit = function (this: InteractionCollector<CollectedInteraction>, event, ...args) {
    if (event === 'collect') collected.add(args[0] as Interaction);
    return emit.call(this, event, ...args);
  };
}

export function wasCollected(interaction: Interaction) {
  return collected.has(interaction);
}
