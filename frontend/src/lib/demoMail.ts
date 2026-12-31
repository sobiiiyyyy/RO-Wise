/** Where a code went, in words. Demo addresses are written to a file on the PC, not e-mailed. */
export function codeDestination(delivery: 'email' | 'local', email: string): string {
  return delivery === 'local'
    ? `This is a demo address, so no e-mail is sent. On the PC, open the .ro-wise-demo-mail folder in your user folder and read ${email}.txt.`
    : `Enter the 6-digit code we sent to ${email}. Check spam if it has not arrived in a minute.`;
}
