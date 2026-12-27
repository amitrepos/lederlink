import type { Metadata } from 'next';
import Link from 'next/link';
import { choosePasswordAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { MAX_PASSWORD, MIN_PASSWORD } from '@/domain/form';
import { readLink } from '@/server/links';

// The address holds the secret link, so it is never passed on to another website.
export const metadata: Metadata = {
  title: 'Choose your password',
  referrer: 'same-origin',
  robots: { index: false },
};

type Props = { params: Promise<{ token: string }> };

export default async function PasswordPage({ params }: Props) {
  const { token } = await params;
  const link = await readLink(token);
  if (!link) {
    return (
      <div className="wrap stack">
        <h1 className="headline">This link no longer works</h1>
        <p className="lead">
          Each link works once and only for a limited time. Contact us and we send you a new one.
        </p>
        <Link className="button" href="/contact">
          Contact us
        </Link>
      </div>
    );
  }
  const field = {
    type: 'password',
    autoComplete: 'new-password',
    required: true,
    minLength: MIN_PASSWORD,
    maxLength: MAX_PASSWORD,
  };
  return (
    <div className="wrap stack narrow">
      <h1 className="headline">Choose your password</h1>
      <p className="lead">
        Hello {link.name}. You will log in with {link.email}.
      </p>
      <ActionForm action={choosePasswordAction.bind(null, token)} button="Save password">
        <input type="hidden" name="username" autoComplete="username" value={link.email} />
        <label>
          New password, at least {MIN_PASSWORD} characters
          <input name="password" {...field} />
        </label>
        <label>
          The same password again
          <input name="repeat" {...field} />
        </label>
      </ActionForm>
    </div>
  );
}
