import { useState } from 'react';
import { Check, Copy, MailCheck, TriangleAlert } from 'lucide-react';
import type { IssuedCredentialsResponse } from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';

/**
 * Outcome of creating an account or resetting credentials. When the e-mail went out,
 * the password is never shown. When it did not, the password is shown exactly once.
 */
export function CredentialsResultModal({
  result,
  onClose,
}: {
  result: IssuedCredentialsResponse | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!result) return null;
  const sent = result.delivery.status === 'sent';

  async function copy() {
    if (!result?.temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(result.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={sent ? 'Credentials sent' : 'Share these credentials securely'}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      {sent ? (
        <div className="flex gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
            <MailCheck className="h-5 w-5" aria-hidden />
          </span>
          <div className="text-sm text-ink-700">
            <p className="font-medium text-ink-900">{result.user.fullName}</p>
            <p className="mt-1">
              A temporary password was e-mailed to <strong>{result.user.email}</strong>. They must set their own
              password at first sign-in.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Alert tone="warning" title="The e-mail was not delivered">
            {result.delivery.message}
          </Alert>
          <div>
            <p className="text-xs text-ink-500">Temporary password for {result.user.email}</p>
            <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-ink-900 px-4 py-3">
              <code className="flex-1 font-mono text-lg tracking-wider text-white">{result.temporaryPassword}</code>
              <button
                type="button"
                onClick={() => void copy()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-300 hover:bg-white/10 hover:text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <p className="flex items-start gap-2 text-xs text-ink-500">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
            This is shown once and is not stored. Hand it over in person or by phone, not in a group chat.
          </p>
        </div>
      )}
    </Modal>
  );
}
