import { session } from "$app/session.svelte";
import { checkLobbyCode } from "$lib/lobbyCode";
import { t } from "$i18n/en";

/**
 * Joining with a typed lobby code, for both looks' start screens: joins, or returns why the code
 * cannot be right (shown under the field).
 */
export function joinWithCode(code: string): string | null {
  const check = checkLobbyCode(code);
  if (!check.ok) {
    session.sfx("deny");
    return check.reason === "length" ? t.start.codeLength : t.start.codeCharacter(check.character);
  }
  session.join(check.code);
  return null;
}
