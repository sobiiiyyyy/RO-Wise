import { verifyPassword } from './password.ts';
import { AppError } from './errors.ts';

/**
 * Password acceptance beyond the length/character policy.
 *
 * The policy (12+ chars, upper, lower, digit) is necessary but not sufficient:
 * "Password1234" satisfies it and is in every cracking dictionary. These checks
 * reject the passwords attackers try first — common choices, keyboard runs, the
 * user's own name or e-mail, the product name — and any of the user's recent ones.
 */

/** The most common passwords in public breach corpora that still pass a 12-char policy, plus local ones. */
const COMMON = [
  'password', 'passw0rd', 'qwerty', 'qwertyuiop', 'asdfgh', 'zxcvbn', 'letmein', 'welcome',
  'administrator', 'iloveyou', 'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess',
  'superman', 'starwars', 'trustno1', 'master', 'shadow', 'freedom', 'whatever', 'computer',
  'changeme', 'default', 'secret', 'pakistan', 'karachi', 'lahore', 'islamabad', 'szabist',
  'rowise', 'ro-wise', 'reverseosmosis', 'water', 'summer', 'winter', 'spring', 'autumn',
];

const SEQUENCES = ['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

export interface PasswordContext {
  email?: string;
  fullName?: string;
  /** Current hash plus recent history; the new password must match none of them. */
  previousHashes?: string[];
}

function weakness(password: string, context: PasswordContext): string | null {
  const lower = password.toLowerCase();
  const letters = lower.replace(/[^a-z]/g, '');

  if (/(.)\1{3,}/.test(password)) return 'Avoid repeating the same character four or more times';

  for (const run of SEQUENCES) {
    for (let i = 0; i + 5 <= run.length; i += 1) {
      if (lower.includes(run.slice(i, i + 5))) return 'Avoid keyboard or alphabet sequences such as "12345" or "qwert"';
    }
  }

  for (const word of COMMON) {
    if (letters.includes(word.replace(/[^a-z]/g, '')) && word.length >= 5) {
      return 'This password is built on a common word that attackers try first';
    }
  }

  const local = context.email?.split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
  if (local.length >= 4 && lower.replace(/[^a-z0-9]/g, '').includes(local)) {
    return 'Do not include your e-mail address in your password';
  }

  for (const part of (context.fullName ?? '').toLowerCase().split(/\s+/)) {
    if (part.length >= 4 && lower.includes(part)) return 'Do not include your name in your password';
  }

  return null;
}

/** Throws a 422 WEAK_PASSWORD when the password is guessable or recently used. */
export async function assertPasswordAcceptable(password: string, context: PasswordContext = {}): Promise<void> {
  const problem = weakness(password, context);
  if (problem) {
    throw new AppError({
      status: 422,
      code: 'WEAK_PASSWORD',
      message: problem,
      details: [{ path: 'newPassword', message: problem }],
    });
  }

  for (const hash of context.previousHashes ?? []) {
    if (await verifyPassword(hash, password)) {
      const message = 'Choose a password you have not used recently';
      throw new AppError({ status: 422, code: 'WEAK_PASSWORD', message, details: [{ path: 'newPassword', message }] });
    }
  }
}
