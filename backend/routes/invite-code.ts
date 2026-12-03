import { randomBytes } from "node:crypto";

const INVITE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function formatInviteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function generateInviteCode(): string {
  const limit = 256 - (256 % INVITE_CHARACTERS.length);
  let code = "";
  while (code.length < 8) {
    for (const byte of randomBytes(8 - code.length)) {
      if (byte < limit)
        code += INVITE_CHARACTERS[byte % INVITE_CHARACTERS.length];
    }
  }
  return formatInviteCode(code);
}
