import type { Metadata } from 'next';
import Link from 'next/link';
import { returnUpdateAction, verifyUpdateAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { Photos } from '@/components/portal/photos';
import { Announcements } from '@/components/portal/announcements';
import { berlinTime, count, shortDate } from '@/domain/format';
import { requireUserWho } from '@/server/session';
import { countWaiting, listWaiting } from '@/server/updates';

export const metadata: Metadata = { title: 'Updates to check' };

export default async function UpdatesPage() {
  const user = await requireUserWho('verifyUpdates');
  const [waiting, total] = await Promise.all([listWaiting(user), countWaiting(user)]);
  return (
    <>
      <h1>Updates to check</h1>
      <p className="sub">
        {waiting.length === 0
          ? 'Nothing to check. New supplier updates appear here.'
          : `${count(total, 'update')}, the oldest first. The brand sees an update once you verify it, so look for factory and supplier names first, also in photos.`}
      </p>
      <Announcements>
        {waiting.map((update) => (
          <section
            className="panel"
            key={update.id}
            aria-label={`Update for ${update.orderNumber}`}
          >
            <h2>
              <Link href={`/portal/orders/${update.orderNumber}`}>
                {update.orderNumber}, {update.item}
              </Link>
            </h2>
            <p className="note-text">{update.note}</p>
            <Photos keys={update.photos} />
            <small>
              {update.stage}
              {update.completesStage ? ' reported complete' : ' in progress'},{' '}
              {shortDate(update.happenedOn)}
            </small>
            <small>
              {update.factory}, for {update.brand}. Sent by {update.submittedBy},{' '}
              {berlinTime(update.submittedAt)} in Berlin
            </small>
            <ActionForm action={verifyUpdateAction.bind(null, update.id)} button="Verify" />
            <details>
              <summary>Send back</summary>
              <ActionForm
                action={returnUpdateAction.bind(null, update.id)}
                button="Send back to the supplier"
                outline
              >
                <label>
                  What should be corrected?
                  <textarea name="reason" rows={2} required maxLength={500} />
                </label>
              </ActionForm>
            </details>
          </section>
        ))}
      </Announcements>
    </>
  );
}
