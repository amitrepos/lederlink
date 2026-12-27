import type { Metadata } from 'next';
import Link from 'next/link';
import { OrderStatus } from '@/components/portal/order-status';
import { berlinTime, count } from '@/domain/format';
import { internalReport } from '@/server/reports';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Needs attention' };

export default async function AttentionPage() {
  const { behind, suppliers, waiting, withoutSample } = await internalReport(
    await requireUserWho('seeInternalReport'),
  );
  return (
    <>
      <h1>Needs attention</h1>
      <p className="sub">Only for Lederlink staff.</p>
      <section className="panel">
        <h2>Updates waiting for a check</h2>
        <p>
          {waiting.oldest
            ? `${count(waiting.number, 'update')}. The oldest arrived on ${berlinTime(waiting.oldest)}.`
            : 'None.'}
        </p>
        {waiting.oldest && (
          <p>
            <Link className="button" href="/portal/updates">
              Check updates
            </Link>
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Orders behind plan</h2>
        {behind.length === 0 && <p>None.</p>}
        <ul className="history">
          {behind.map((order) => (
            <li key={order.id}>
              <Link href={`/portal/orders/${order.orderNumber}`}>
                {order.orderNumber}, {order.item}
              </Link>
              <small>
                {order.brand}, {order.factory}
              </small>
              <OrderStatus order={order} />
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2>Delays by supplier</h2>
        {suppliers.length === 0 && <p>None.</p>}
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Delays by supplier">
          <table>
            <thead>
              <tr>
                <th scope="col">Supplier</th>
                <th scope="col">Orders in progress</th>
                <th scope="col">Behind plan</th>
                <th scope="col">Average delay</th>
                <th scope="col">Longest delay</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((row) => (
                <tr key={row.supplier}>
                  <td>{row.supplier}</td>
                  <td>{row.orders}</td>
                  <td>{row.behind}</td>
                  <td>{count(row.averageDelay, 'day')}</td>
                  <td>{count(row.longestDelay, 'day')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>Orders without a sample report</h2>
        {withoutSample.length === 0 && <p>None.</p>}
        <ul className="links">
          {withoutSample.map(({ orderNumber, item }) => (
            <li key={orderNumber}>
              <Link href={`/portal/orders/${orderNumber}`}>
                {orderNumber}, {item}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
