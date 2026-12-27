import type { Metadata } from 'next';
import Link from 'next/link';
import { OrderStatus, StageProgress } from '@/components/portal/order-status';
import { may } from '@/domain/access';
import { count, readId, wholeNumber } from '@/domain/format';
import { summary } from '@/domain/progress';
import { listFinishedOrders, listOrders, listToCorrect } from '@/server/access/orders';
import { requireUser } from '@/server/session';
import { countWaiting } from '@/server/updates';

export const metadata: Metadata = { title: 'Orders' };

type Props = { searchParams: Promise<{ show?: string; page?: string }> };

export default async function OrdersPage({ searchParams }: Props) {
  const user = await requireUser();
  const query = await searchParams;
  const finished = query.show === 'finished';
  const page = readId(String(query.page)) ?? 1;
  const list = finished ? await listFinishedOrders(user, page) : await listOrders(user, page);
  const { orders, statuses, hasMore } = list;
  const waiting = may(user.userType, 'verifyUpdates') ? await countWaiting(user) : 0;
  const toCorrect = may(user.userType, 'sendUpdates') ? await listToCorrect(user) : [];
  const behind = statuses.filter((status) => status === 'late' || status === 'at risk').length;
  const here = (number: number) =>
    `/portal/orders?${finished ? 'show=finished&' : ''}page=${number}`;

  return (
    <>
      <h1>{finished ? 'Finished orders' : 'Orders'}</h1>
      <p className="sub">
        {finished
          ? 'Shipped and cancelled orders, the newest first.'
          : statuses.length === 0
            ? 'No orders in progress. New ones appear here as soon as Lederlink has entered them.'
            : `${behind === 0 ? 'All orders are on plan' : `${behind} of ${count(statuses.length, 'order')} behind plan`}: ${summary(statuses)}.`}
      </p>
      {toCorrect.length > 0 && (
        <section className="panel">
          <h2>Please correct</h2>
          <p>Lederlink sent back an update for:</p>
          <ul className="links">
            {toCorrect.map(({ orderNumber, item }) => (
              <li key={orderNumber}>
                <Link className="button" href={`/portal/orders/${orderNumber}`}>
                  {orderNumber}, {item}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="actions">
        {may(user.userType, 'editOrders') && (
          <Link className="button" href="/portal/orders/new">
            New order
          </Link>
        )}
        {waiting > 0 && (
          <Link className="button outline" href="/portal/updates">
            {count(waiting, 'update')} to check
          </Link>
        )}
        <Link
          className="button outline"
          href={finished ? '/portal/orders' : '/portal/orders?show=finished'}
        >
          {finished ? 'Orders in progress' : 'Finished orders'}
        </Link>
      </p>
      <p>
        Export all orders to{' '}
        <a href="/portal/orders/export/xlsx" download>
          Excel
        </a>{' '}
        or{' '}
        <a href="/portal/orders/export/csv" download>
          CSV
        </a>
      </p>
      {finished && orders.length === 0 && <p>No finished orders.</p>}
      <ul className="orders">
        {orders.map((order) => (
          <li key={order.orderNumber}>
            <Link href={`/portal/orders/${order.orderNumber}`}>
              <span>
                <b>{order.item}</b>
                <small>
                  {order.orderNumber}, {wholeNumber(order.quantity)} pieces
                </small>
                <small>
                  {[order.brand, order.factory, `${order.city}, ${order.country}`]
                    .filter(Boolean)
                    .join(', ')}
                </small>
              </span>
              <StageProgress order={order} />
              <OrderStatus order={order} />
            </Link>
          </li>
        ))}
      </ul>
      <p className="actions">
        {page > 1 && (
          <Link className="button outline" href={here(page - 1)}>
            Previous page
          </Link>
        )}
        {hasMore && (
          <Link className="button outline" href={here(page + 1)}>
            Next page
          </Link>
        )}
      </p>
    </>
  );
}
