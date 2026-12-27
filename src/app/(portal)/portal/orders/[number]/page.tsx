import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { setCancelledAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { Documents } from '@/components/portal/documents';
import { OrderStatus, WORDS } from '@/components/portal/order-status';
import { Photos } from '@/components/portal/photos';
import { UpdateForm } from '@/components/portal/update-form';
import { may } from '@/domain/access';
import { count, longDate, shortDate, wholeNumber } from '@/domain/format';
import { daysBetween, statusFor, todayInBerlin } from '@/domain/progress';
import { listDocuments } from '@/server/access/files';
import { findOrder, listUpdates, type UpdateView } from '@/server/access/orders';
import { requireUser } from '@/server/session';

export const metadata: Metadata = { title: 'Order' };

type Props = { params: Promise<{ number: string }> };

const STATES = {
  pending: { text: 'Being checked by Lederlink', className: 'warning' },
  verified: { text: 'Verified by Lederlink', className: 'good' },
  returned: { text: 'Sent back', className: 'problem' },
};

const colour = (daysLate: number) => WORDS[statusFor(daysLate)].className;

function lateness(planned: string, actual: string) {
  const days = daysBetween(planned, actual);
  if (days === 0) return '';
  return days > 0 ? `, ${count(days, 'day')} late` : `, ${count(-days, 'day')} early`;
}

export default async function OrderPage({ params }: Props) {
  const user = await requireUser();
  const order = await findOrder(user, (await params).number);
  if (!order) notFound();
  const [updates, documents] = await Promise.all([
    listUpdates(user, order),
    listDocuments(user, order),
  ]);
  const { next, expected } = order.progress;
  const active = order.state === 'active';
  const reports = may(user.userType, 'sendUpdates') && active;
  const corrected = new Set(updates.map(({ replacesUpdateId }) => replacesUpdateId));
  const isOpen = ({ id, state }: UpdateView) =>
    reports && state === 'returned' && !corrected.has(id);
  const toCorrect = updates.filter(isOpen);
  const others = updates.filter((update) => !isOpen(update));

  const facts = [
    ['Quantity', `${wholeNumber(order.quantity)} pieces`],
    ['Product type', order.productType],
    ['Start date', longDate(order.startDate)],
    ['Brand', order.brand],
    ['Purchase order number', order.poNumber],
    ['Factory', order.factory],
    ['Made in', `${order.city}, ${order.country}`],
    ['Imported from', order.importedFrom],
  ];
  return (
    <>
      <p className="back">
        <Link href="/portal/orders">All orders</Link>
      </p>
      <h1>{order.item}</h1>
      <p className="sub">{order.orderNumber}</p>
      <OrderStatus order={order} />
      {toCorrect.map((update) => (
        <section className="panel" key={update.id} aria-label="Correct and send again">
          <h2>Correct and send again</h2>
          <p className="problem">Sent back: {update.returnReason}</p>
          <Photos keys={update.photos} />
          <UpdateForm
            orderNumber={order.orderNumber}
            stage={next ?? order.stages[0]!}
            today={todayInBerlin()}
            returned={update}
            canComplete={update.stage === next?.name}
          />
        </section>
      ))}
      {reports && next && (
        <section className="panel">
          <h2>Report progress: {next.name}</h2>
          <p>Planned by {longDate(next.plannedDate)}. Lederlink checks each update.</p>
          <UpdateForm orderNumber={order.orderNumber} stage={next} today={todayInBerlin()} />
        </section>
      )}
      <dl className="panel facts">
        {facts.map(
          ([name, value]) =>
            value && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      <section className="panel">
        <h2>Timeline</h2>
        <ol className="timeline">
          {order.stages.map((stage) => (
            <li key={stage.id} aria-current={stage === next ? 'step' : undefined}>
              <b>{stage.name}</b>
              <span>Planned {shortDate(stage.plannedDate)}</span>
              {stage.completedOn ? (
                <span className={colour(daysBetween(stage.plannedDate, stage.completedOn))}>
                  Done {shortDate(stage.completedOn)}
                  {lateness(stage.plannedDate, stage.completedOn)}
                </span>
              ) : (
                <span>
                  {active
                    ? `Expected ${shortDate(expected(stage))}${lateness(stage.plannedDate, expected(stage))}`
                    : 'Not done'}
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>
      <section className="panel">
        <h2>Updates</h2>
        {others.length === 0 && (
          <p>{toCorrect.length > 0 ? 'No other updates.' : 'No updates yet.'}</p>
        )}
        <ul className="history">
          {others.map((update) => (
            <li key={update.id}>
              <p className="note-text">{update.note}</p>
              <Photos keys={update.photos} />
              <small>
                {update.stage}
                {update.completesStage && ' complete'}, {shortDate(update.happenedOn)}
              </small>
              <b className={STATES[update.state].className}>
                {STATES[update.state].text}
                {update.returnReason && `: ${update.returnReason}`}
              </b>
            </li>
          ))}
        </ul>
      </section>
      <Documents
        orderNumber={order.orderNumber}
        documents={documents}
        mayAdd={may(user.userType, 'uploadReports')}
      />
      {may(user.userType, 'editOrders') && (
        <section className="panel">
          <h2>Change this order</h2>
          {active && (
            <p>
              <Link className="button" href={`/portal/orders/${order.orderNumber}/edit`}>
                Edit order
              </Link>
            </p>
          )}
          {may(user.userType, 'cancelOrders') ? (
            <>
              <p>
                {active
                  ? 'A cancelled order stays visible, but gets no more updates. You can undo this.'
                  : 'This order is cancelled. You can make it active again.'}
              </p>
              <ActionForm
                action={setCancelledAction.bind(null, order.orderNumber, active)}
                button={active ? 'Cancel order' : 'Reopen order'}
                outline
              />
            </>
          ) : (
            <p>Only an admin can cancel or reopen an order.</p>
          )}
        </section>
      )}
    </>
  );
}
