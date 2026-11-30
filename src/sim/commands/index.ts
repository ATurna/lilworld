/**
 * Commands (D3): the only way player actions change sim state, logged so saves can replay them.
 * The pipeline and real commands arrive in M5; `noop` is a placeholder so the log has a type.
 */

export type Command = { readonly type: 'noop' };

export const COMMAND_TYPES: readonly Command['type'][] = ['noop'];

/** A command and the sim day it was applied on. */
export interface LoggedCommand {
  readonly day: number;
  readonly command: Command;
}
