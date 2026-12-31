import { mkdir, writeFile, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';
import { logger } from '../utils/logger.ts';

/**
 * Outgoing e-mail.
 *
 *   • test           → in-memory outbox (no network); tests assert on `outbox`
 *   • SMTP_HOST set  → real SMTP (e.g. Google Workspace: smtp.gmail.com:465 + app password)
 *   • otherwise      → disabled; callers fall back to showing the password once
 *
 * Credentials never appear in logs: only the recipient and the outcome are logged.
 */

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type MailOutcome = { status: 'sent' } | { status: 'disabled' } | { status: 'failed'; error: string };

/** Messages "sent" while NODE_ENV=test. */
export const outbox: OutgoingMail[] = [];

let transporter: Transporter | null = null;

export function isMailConfigured(): boolean {
  return env.isTest || Boolean(env.SMTP_HOST);
}

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

export function localDemoMail(email: string) {
  return env.NODE_ENV === 'development' && /^[a-z0-9_-]+@ro-wise\.local$/i.test(email);
}

export async function sendMail(mail: OutgoingMail): Promise<MailOutcome> {
  if (env.isTest) {
    outbox.push(mail);
    return { status: 'sent' };
  }
  try {
    if (localDemoMail(mail.to)) {
      const directory = join(homedir(), '.ro-wise-demo-mail');
      const file = join(directory, mail.to.toLowerCase() + '.txt');
      const temp = file + '.' + randomUUID();
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(temp, mail.subject + '\n\n' + mail.text, { mode: 0o600 });
      await rename(temp, file);
      return { status: 'sent' };
    }
    if (!env.SMTP_HOST) return { status: 'disabled' };

    await getTransporter().sendMail({
      from: env.MAIL_FROM ?? `RO-Wise <${env.SMTP_USER ?? 'no-reply@localhost'}>`,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    logger.info({ to: mail.to }, 'mail sent');
    return { status: 'sent' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    logger.error({ to: mail.to, err: message }, 'mail delivery failed');
    return { status: 'failed', error: message };
  }
}

/** Verifies the SMTP login without sending anything (used by `npm run mail:test`). */
export async function verifySmtp(): Promise<void> {
  if (!env.SMTP_HOST) throw new Error('SMTP_HOST is not set in .env');
  await getTransporter().verify();
}

/* ── templates ────────────────────────────────────────────────────────────── */

/** E-mail clients ignore CSS variables, so the theme's hex values are inlined (see docs/COLOR_SYSTEM.md). */
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] as string);

export function credentialsEmail(input: {
  fullName: string;
  email: string;
  temporaryPassword: string;
  expiresAt: Date;
  reason: 'created' | 'reset';
}): OutgoingMail {
  const loginUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/login`;
  const expires = input.expiresAt.toUTCString();
  const intro =
    input.reason === 'created'
      ? 'An administrator has created your RO-Wise account.'
      : 'An administrator has issued new sign-in credentials for your RO-Wise account.';

  const text = [
    `Hello ${input.fullName},`,
    '',
    intro,
    '',
    `Sign in:            ${loginUrl}`,
    `E-mail:             ${input.email}`,
    `Temporary password: ${input.temporaryPassword}`,
    '',
    `You will be asked to choose your own password when you first sign in.`,
    `The temporary password expires on ${expires}.`,
    '',
    'If you were not expecting this message, contact your plant administrator.',
    '',
    '— RO-Wise',
  ].join('\n');

  const html = `<!doctype html>
<html><body style="margin:0;background:#f6fbfd;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#202b30">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6fbfd;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e0e9ed;border-radius:12px;overflow:hidden">
        <tr><td style="background:#04191f;padding:20px 28px;color:#ffffff;font-size:16px;font-weight:600">
          RO-Wise <span style="color:#2ebaba;font-weight:500;font-size:12px;letter-spacing:.12em;text-transform:uppercase;margin-left:8px">RO operations</span>
        </td></tr>
        <tr><td style="padding:28px">
          <p style="margin:0 0 12px;font-size:15px">Hello ${escapeHtml(input.fullName)},</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4c575b">${intro}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6fbfd;border:1px solid #e0e9ed;border-radius:8px">
            <tr><td style="padding:14px 16px;font-size:13px;color:#6a757a;width:150px">E-mail</td>
                <td style="padding:14px 16px;font-size:14px;font-weight:600">${escapeHtml(input.email)}</td></tr>
            <tr><td style="padding:14px 16px;font-size:13px;color:#6a757a;border-top:1px solid #e0e9ed">Temporary password</td>
                <td style="padding:14px 16px;font-size:16px;font-weight:600;font-family:Consolas,monospace;letter-spacing:.06em;border-top:1px solid #e0e9ed">${escapeHtml(input.temporaryPassword)}</td></tr>
          </table>
          <p style="margin:24px 0">
            <a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#008282;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:8px">Sign in to RO-Wise</a>
          </p>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#4c575b">You will be asked to choose your own password when you first sign in. The temporary password expires on <strong>${escapeHtml(expires)}</strong>.</p>
          <p style="margin:0;font-size:12px;line-height:1.6;color:#6a757a">If you were not expecting this message, contact your plant administrator. Never share your password — RO-Wise staff will not ask for it.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  return { to: input.email, subject: 'Your RO-Wise account credentials', text, html };
}

/* ── security notifications ───────────────────────────────────────────────── */

/** Shared branded frame for the short security messages below. */
function frame(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html><body style="margin:0;background:#f6fbfd;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#202b30">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6fbfd;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e0e9ed;border-radius:12px;overflow:hidden">
        <tr><td style="background:#04191f;padding:20px 28px;color:#ffffff;font-size:16px;font-weight:600">
          RO-Wise <span style="color:#2ebaba;font-weight:500;font-size:12px;letter-spacing:.12em;text-transform:uppercase;margin-left:8px">${escapeHtml(title)}</span>
        </td></tr>
        <tr><td style="padding:28px;font-size:14px;line-height:1.6;color:#4c575b">${bodyHtml}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export function resetCodeEmail(input: { fullName: string; email: string; code: string; minutes: number; ip: string | null }): OutgoingMail {
  const text = [
    `Hello ${input.fullName},`,
    '',
    `Your RO-Wise verification code is: ${input.code}`,
    '',
    `It expires in ${input.minutes} minutes and can be used once.`,
    input.ip ? `Requested from IP ${input.ip}.` : '',
    '',
    'If you did not ask to reset your password, ignore this e-mail — your password has not changed.',
    'Never share this code. RO-Wise staff will never ask for it.',
  ].join('\n');

  const html = frame(
    'Password reset',
    `<p style="margin:0 0 12px;color:#202b30">Hello ${escapeHtml(input.fullName)},</p>
     <p style="margin:0 0 18px">Use this code to reset your RO-Wise password:</p>
     <p style="margin:0 0 18px;font-family:Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:.35em;color:#04191f;background:#eef8f8;border:1px solid #a7e8e7;border-radius:10px;padding:14px 18px;text-align:center">${escapeHtml(input.code)}</p>
     <p style="margin:0 0 8px">It expires in <strong>${input.minutes} minutes</strong> and works once.${input.ip ? ` Requested from IP ${escapeHtml(input.ip)}.` : ''}</p>
     <p style="margin:0;font-size:12px;color:#6a757a">Didn&rsquo;t ask for this? Ignore this e-mail &mdash; your password has not changed. Never share this code; RO-Wise staff will never ask for it.</p>`
  );
  return { to: input.email, subject: `${input.code} is your RO-Wise verification code`, text, html };
}

const codeBlock = (code: string) =>
  `<p style="margin:0 0 18px;font-family:Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:.35em;color:#04191f;background:#eef8f8;border:1px solid #a7e8e7;border-radius:10px;padding:14px 18px;text-align:center">${escapeHtml(code)}</p>`;

export function loginCodeEmail(input: { fullName: string; email: string; code: string; minutes: number }): OutgoingMail {
  const text = [
    `Hello ${input.fullName},`,
    '',
    `Your RO-Wise sign-in verification code is: ${input.code}`,
    `It expires in ${input.minutes} minutes and works once.`,
    '',
    'If you did not try to sign in, change your password: someone else may know it.',
    'Never share this code. RO-Wise staff will never ask for it.',
  ].join('\n');
  const html = frame(
    'Sign-in code',
    `<p style="margin:0 0 12px;color:#202b30">Hello ${escapeHtml(input.fullName)},</p>
     <p style="margin:0 0 18px">Enter this code to finish signing in to RO-Wise:</p>
     ${codeBlock(input.code)}
     <p style="margin:0 0 8px">It expires in <strong>${input.minutes} minutes</strong> and works once.</p>
     <p style="margin:0;font-size:12px;color:#6a757a">Didn&rsquo;t try to sign in? Change your password: someone else may know it. Never share this code; RO-Wise staff will never ask for it.</p>`
  );
  return { to: input.email, subject: 'RO-Wise sign-in code', text, html };
}

export function emailChangeCodeEmail(input: { fullName: string; email: string; code: string; minutes: number }): OutgoingMail {
  const text = [
    `Hello ${input.fullName},`,
    '',
    `Your code to confirm this e-mail address is: ${input.code}`,
    `It expires in ${input.minutes} minutes. After you enter it, you will sign in to RO-Wise with ${input.email}.`,
    '',
    'If you were not expecting this, ignore this e-mail. Nothing changes without the code.',
  ].join('\n');
  const html = frame(
    'Confirm your e-mail',
    `<p style="margin:0 0 12px;color:#202b30">Hello ${escapeHtml(input.fullName)},</p>
     <p style="margin:0 0 18px">Enter this code in RO-Wise to use <strong>${escapeHtml(input.email)}</strong> for signing in:</p>
     ${codeBlock(input.code)}
     <p style="margin:0 0 8px">It expires in <strong>${input.minutes} minutes</strong>.</p>
     <p style="margin:0;font-size:12px;color:#6a757a">Not expecting this? Ignore this e-mail. Nothing changes without the code.</p>`
  );
  return { to: input.email, subject: 'Confirm your new RO-Wise e-mail', text, html };
}

export function emailChangedEmail(input: { to: string; fullName: string; oldEmail: string; newEmail: string }): OutgoingMail {
  const text = [
    `Hello ${input.fullName},`,
    '',
    `The sign-in e-mail for your RO-Wise account changed from ${input.oldEmail} to ${input.newEmail}.`,
    'Sign-in codes now go to the new address, and every signed-in session has been signed out.',
    '',
    'If you did not expect this, contact your plant administrator immediately.',
  ].join('\n');
  const html = frame(
    'Security notice',
    `<p style="margin:0 0 12px;color:#202b30">Hello ${escapeHtml(input.fullName)},</p>
     <p style="margin:0 0 12px">The sign-in e-mail for your RO-Wise account changed from <strong>${escapeHtml(input.oldEmail)}</strong> to <strong>${escapeHtml(input.newEmail)}</strong>. Sign-in codes now go to the new address, and every signed-in session has been signed out.</p>
     <p style="margin:0;color:#cc262e;font-weight:600">If you did not expect this, contact your plant administrator immediately.</p>`
  );
  return { to: input.to, subject: 'Your RO-Wise sign-in e-mail was changed', text, html };
}

export function passwordChangedEmail(input: { fullName: string; email: string; when: Date; ip: string | null }): OutgoingMail {
  const when = input.when.toUTCString();
  const text = [
    `Hello ${input.fullName},`,
    '',
    `The password for your RO-Wise account was changed on ${when}${input.ip ? ` from IP ${input.ip}` : ''}.`,
    'Every other signed-in session has been signed out.',
    '',
    'If this was not you, contact your plant administrator immediately.',
  ].join('\n');
  const html = frame(
    'Security notice',
    `<p style="margin:0 0 12px;color:#202b30">Hello ${escapeHtml(input.fullName)},</p>
     <p style="margin:0 0 12px">The password for your RO-Wise account was changed on <strong>${escapeHtml(when)}</strong>${input.ip ? ` from IP ${escapeHtml(input.ip)}` : ''}. Every other signed-in session has been signed out.</p>
     <p style="margin:0;color:#cc262e;font-weight:600">If this was not you, contact your plant administrator immediately.</p>`
  );
  return { to: input.email, subject: 'Your RO-Wise password was changed', text, html };
}

export function lockoutAlertEmail(input: { fullName: string; email: string; minutes: number; ip: string | null }): OutgoingMail {
  const text = [
    `Hello ${input.fullName},`,
    '',
    `Your RO-Wise account was locked for ${input.minutes} minutes after repeated failed sign-in attempts${input.ip ? ` (last from IP ${input.ip})` : ''}.`,
    'If this was you, wait and try again, or use "Forgot password".',
    'If it was not you, someone may be guessing your password — tell your administrator.',
  ].join('\n');
  const html = frame(
    'Security alert',
    `<p style="margin:0 0 12px;color:#202b30">Hello ${escapeHtml(input.fullName)},</p>
     <p style="margin:0 0 12px">Your account was <strong>locked for ${input.minutes} minutes</strong> after repeated failed sign-in attempts${input.ip ? ` (last from IP ${escapeHtml(input.ip)})` : ''}.</p>
     <p style="margin:0">If this was you, wait and try again or use <em>Forgot password</em>. If it was not, someone may be guessing your password &mdash; tell your administrator.</p>`
  );
  return { to: input.email, subject: 'RO-Wise security alert: account locked', text, html };
}

/**
 * Fire-and-forget delivery for security mail. The HTTP response must not wait on SMTP:
 * a slower answer for real accounts than for unknown ones would reveal who has an account.
 */
export function sendInBackground(mail: OutgoingMail): void {
  void sendMail(mail).catch(() => undefined);
}
