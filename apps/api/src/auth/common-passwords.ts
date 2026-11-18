/**
 * The 10,000 most common passwords (SecLists, MIT licence:
 * Passwords/Common-Credentials/10k-most-common.txt), shipped beside this file
 * and copied into dist by `pnpm build`. A sign-up or a new password that is
 * one of them is refused (Update 5, Prompt 6). Compared without case.
 */
import { readFileSync } from 'node:fs';

let list: Set<string> | null = null;

export function isCommonPassword(password: string): boolean {
  list ??= new Set(readFileSync(new URL('./common-passwords.txt', import.meta.url), 'utf8')
    .split('\n').map((p) => p.trim().toLowerCase()).filter((p) => p !== ''));
  return list.has(password.trim().toLowerCase());
}
