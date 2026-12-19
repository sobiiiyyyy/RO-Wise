/**
 * SMTP check:  npm run mail:test                → verifies the SMTP login only
 *              npm run mail:test -- you@x.com   → also sends a sample credentials e-mail
 */
import { env } from '../src/config/env.ts';
import { credentialsEmail, sendMail, verifySmtp } from '../src/services/mail.service.ts';

const to = process.argv[2];

try {
  console.warn(`SMTP ${env.SMTP_HOST}:${env.SMTP_PORT} (secure=${env.SMTP_SECURE}) as ${env.SMTP_USER ?? '(no auth)'}`);
  await verifySmtp();
  console.warn('✔ SMTP login succeeded');

  if (to) {
    const outcome = await sendMail(
      credentialsEmail({
        fullName: 'Test Recipient',
        email: to,
        // secrets-allow: placeholder shown in a sample e-mail, not a credential
        temporaryPassword: 'Sample-Only-1234',
        expiresAt: new Date(Date.now() + 72 * 3_600_000),
        reason: 'created',
      })
    );
    console.warn(outcome.status === 'sent' ? `✔ Sample e-mail sent to ${to}` : `✖ ${JSON.stringify(outcome)}`);
  }
  process.exit(0);
} catch (error) {
  console.error('✖ SMTP check failed:', error instanceof Error ? error.message : error);
  process.exit(1);
}
