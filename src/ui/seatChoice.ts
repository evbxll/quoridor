import { type Bot, botOf, type PresetId, snapToPreset, withModel } from "./bots";
import { HUMAN, type Player } from "./controller";
import { MAIN_MODEL } from "./modelInfo";

/** The heuristic levels a seat's picker offers, by preset. */
export const HEURISTIC_CHOICES: readonly PresetId[] = ["beginner", "normal"];

/** A network player's strength: its search budget, the Fast (32 simulations) or the Strong (200) preset. */
export type Strength = "fast" | "strong";
export const STRENGTHS: readonly Strength[] = ["fast", "strong"];

/** The prefix of a picker entry that seats a network: `net:` and the model id, or nothing after it for the board's main network. */
const NETWORK = "net:";

/** The picker entry for a network model (`MAIN_MODEL` for the board's main network). */
export const networkChoice = (model: string): string => `${NETWORK}${model}`;

/** The entry a seat's picker shows for a player: Human, a heuristic level, or the network it plays with. */
export function choiceOf(player: Player): string {
  if (player === HUMAN) return HUMAN;
  return player.engine === "network" ? networkChoice(player.model ?? MAIN_MODEL) : snapToPreset(player).id;
}

/** A network player's strength: the nearer of Fast and Strong. */
export const strengthOf = (bot: Bot): Strength => (snapToPreset(bot).id === "strong" ? "strong" : "fast");

/** The network player with this strength, keeping its model. */
export const withStrength = (bot: Bot, strength: Strength): Bot => withModel(botOf(strength), bot.model);

/**
 * The player that choosing an entry of the picker seats, from the seat's current player: a person, a heuristic level,
 * or a network, which keeps the strength the seat had if it was a network already (Fast otherwise). An entry that is
 * no choice changes nothing (null).
 */
export function playerAfterChoice(current: Player, choice: string): Player | null {
  if (choice === HUMAN) return HUMAN;
  if (HEURISTIC_CHOICES.some((id) => id === choice)) return botOf(choice as PresetId);
  if (!choice.startsWith(NETWORK)) return null;
  const strength = current !== HUMAN && current.engine === "network" ? strengthOf(current) : "fast";
  const model = choice.slice(NETWORK.length);
  return withModel(botOf(strength), model === MAIN_MODEL ? undefined : model);
}
