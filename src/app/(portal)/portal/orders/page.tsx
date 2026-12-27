import type { Metadata } from 'next';
import Link from 'next/link';
import { wholeNumber } from '@/domain/format';
import { listOrders } from '@/server/access/orders';
import { requireUser } from '@/server/session';

export const metadata: Metadata = { title: 'Orders' };

export default async function OrdersPage() {
  const orders = await listOrders(await requireUser());
  return (
    <>
      <h1>Orders</h1>
      <p className="sub">
        {orders.length === 0
          ? 'No orders yet. They appear here as soon as Lederlink has entered them.'
          : `${orders.length === 1 ? '1 order' : `${orders.length} orders`}. Stages and dates follow in the next version.`}
      </p>
      <ul className="orders">
        {orders.map((order) => (
          <li key={order.orderNumber}>
            <Link href={`/portal/orders/${order.orderNumber}`}>
              <b>{order.item}</b>
              <small>
                {order.orderNumber}, {wholeNumber(order.quantity)} pieces
              </small>
              <small>
                {[order.brand, order.factory, `${order.city}, ${order.country}`]
                  .filter(Boolean)
                  .join(', ')}
              </small>
              {order.state === 'cancelled' && <span className="problem">Cancelled</span>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
