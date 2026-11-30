/**
 * Commands (D3, D37): the only way player actions change sim state. A command applies at
 * once, on the current day before that day's tick, and is logged so the run can be replayed.
 * `noop` is a placeholder until the god tools (M5) add real commands.
 */
import type { MapData } from '../map';
import type { SimState } from '../state';
import { tick, type System } from '../tick';

export type Command = { readonly type: 'noop' };

export const COMMAND_TYPES: readonly Command['type'][] = ['noop'];

/** A command and the sim day it was applied on. */
export interface LoggedCommand {
  readonly day: number;
  readonly command: Command;
}

/** Applies a player command now and logs it. Throws on an unknown command type. */
export function issueCommand(state: SimState, map: MapData, command: Command): void {
  if (!COMMAND_TYPES.includes(command.type)) {
    throw new Error(`unknown command ${command.type}`);
  }
  HANDLERS[command.type](state, map, command);
  state.commandLog.push({ day: state.day, command });
}

type Handler<C extends Command> = (state: SimState, map: MapData, command: C) => void;

/** What each command does to state; keyed by type, so a command without a handler won't typecheck. */
const HANDLERS: { readonly [T in Command['type']]: Handler<Extract<Command, { type: T }>> } = {
  noop: () => undefined,
};

/**
 * Ticks `state` up to `untilDay`, issuing each logged command before the tick of its day,
 * so a fresh start plus a command log reproduces the original run.
 */
export function replay(
  state: SimState,
  map: MapData,
  systems: readonly System[],
  log: readonly LoggedCommand[],
  untilDay: number,
): void {
  let next = 0;
  for (;;) {
    for (let entry = log[next]; entry !== undefined && entry.day <= state.day; entry = log[next]) {
      if (entry.day < state.day)
        throw new Error(`command for day ${String(entry.day)} is in the past`);
      issueCommand(state, map, entry.command);
      next++;
    }
    if (state.day >= untilDay) return;
    tick(state, map, systems);
  }
}
