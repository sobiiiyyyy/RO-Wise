/** Where a code went, in words. Demo addresses are written to a file on the PC, not e-mailed. */
export function codeDestination(delivery: 'email' | 'local', email: string): string {
  return delivery === 'local'
    ? `Demo address: no e-mail is sent. On the PC, open .ro-wise-demo-mail in your user folder and read ${email}.txt.`
    : `Enter the 6-digit code we sent to ${email}. Check spam if it has not arrived in a minute.`;
}
