import { hash, verify } from '@node-rs/argon2';

/**
 * Password hashing — Argon2id.
 *
 * Parameters follow the OWASP minimum for Argon2id: m=19 MiB, t=2, p=1. That is
 * roughly 40–60 ms per hash on this class of hardware: slow enough to make offline
 * cracking expensive, fast enough that a login still feels instant.
 *
 * Argon2id (not Argon2i or Argon2d) is the hybrid variant: it resists both
 * side-channel and GPU/ASIC attacks, which is why it is the current default advice.
 */

/**
 * `@node-rs/argon2` exports `Algorithm` as an *ambient const enum*, which cannot be
 * referenced when `verbatimModuleSyntax` is on (and `erasableSyntaxOnly` forbids us
 * declaring our own enum). Argon2id's numeric value is part of the library's stable
 * FFI contract, so it is pinned here with the reason recorded.
 */
const ARGON2ID = 2;

const ARGON2_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456, // KiB = 19 MiB
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, ARGON2_OPTIONS);
}

/**
 * Verifies a password against a stored hash.
 *
 * Returns false rather than throwing on a malformed hash: a corrupted row must
 * behave like a wrong password, never like a server error that reveals the row exists.
 */
export async function verifyPassword(storedHash: string, plainPassword: string): Promise<boolean> {
  try {
    return await verify(storedHash, plainPassword, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

/**
 * A hash of a throwaway password, used to burn the same CPU time when the e-mail
 * does not exist. Without it, "unknown user" answers measurably faster than "wrong
 * password" and the login endpoint becomes a user-enumeration oracle.
 */
let decoyHashPromise: Promise<string> | undefined;

export function decoyHash(): Promise<string> {
  decoyHashPromise ??= hashPassword('not-a-real-password-0Fq3x');
  return decoyHashPromise;
}
