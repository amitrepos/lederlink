import type { Metadata } from 'next';
import Link from 'next/link';
import { OrderStatus } from '@/components/portal/order-status';
import { PrintButton } from '@/components/portal/print-button';
import { longDate, readId, shortDate, wholeNumber } from '@/domain/format';
import { summary, todayInBerlin } from '@/domain/progress';
import { brandChoices, brandReport } from '@/server/reports';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Status report' };

type Props = { searchParams: Promise<{ brand?: string }> };

export default async function ReportPage({ searchParams }: Props) {
  const user = await requireUserWho('seeBrandReport');
  const choices = await brandChoices(user);
  const report = await brandReport(user, readId((await searchParams).brand));
  return (
    <>
      <h1>{report ? `Status report for ${report.brand}` : 'Status report'}</h1>
      {choices.length > 0 && (
        <nav className="actions no-print" aria-label="Brands">
          {choices.map(({ id, name }) => (
            <Link
              key={id}
              className="button outline"
              href={`/portal/report?brand=${id}`}
              aria-current={name === report?.brand ? 'page' : undefined}
            >
              {name}
            </Link>
          ))}
        </nav>
      )}
      {!report && <p>Choose a brand. The report shows only what that brand may see.</p>}
      {report && (
        <>
          <p className="sub">
            {longDate(todayInBerlin())}.{' '}
            {report.orders.length === 0
              ? 'No orders.'
              : `${summary(report.orders.map(({ order }) => order.progress.status))}.`}
          </p>
          <p className="no-print">
            <PrintButton />
          </p>
          {report.orders.map(({ order, updates }) => (
            <article className="panel" key={order.orderNumber}>
              <h2>
                {order.orderNumber}, {order.item}
              </h2>
              <p>
                {wholeNumber(order.quantity)} pieces, {order.city}, {order.country}
                {order.poNumber && `, purchase order ${order.poNumber}`}
              </p>
              <OrderStatus order={order} />
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label={`Stages of ${order.orderNumber}`}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Stage</th>
                      <th scope="col">Planned</th>
                      <th scope="col">Done or expected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.stages.map((stage) => (
                      <tr key={stage.id}>
                        <td>{stage.name}</td>
                        <td>{shortDate(stage.plannedDate)}</td>
                        <td>
                          {stage.completedOn ? 'Done' : 'Expected'}{' '}
                          {shortDate(order.progress.expected(stage))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {updates.length > 0 && <h3>Verified updates</h3>}
              <ul className="history">
                {updates.map((update) => (
                  <li key={update.id}>
                    <p className="note-text">{update.note}</p>
                    <small>
                      {update.stage}, {shortDate(update.happenedOn)}
                    </small>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </>
      )}
    </>
  );
}
