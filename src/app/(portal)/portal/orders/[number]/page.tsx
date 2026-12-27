import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { longDate, wholeNumber } from '@/domain/format';
import { findOrder } from '@/server/access/orders';
import { requireUser } from '@/server/session';

export const metadata: Metadata = { title: 'Order' };

type Props = { params: Promise<{ number: string }> };

export default async function OrderPage({ params }: Props) {
  const order = await findOrder(await requireUser(), (await params).number);
  if (!order) notFound();
  const facts = [
    ['Quantity', `${wholeNumber(order.quantity)} pieces`],
    ['Product type', order.productType],
    ['Start date', longDate(order.startDate)],
    ['Brand', order.brand],
    ['Purchase order number', order.poNumber],
    ['Factory', order.factory],
    ['Made in', `${order.city}, ${order.country}`],
  ];
  return (
    <>
      <p className="back">
        <Link href="/portal/orders">All orders</Link>
      </p>
      <h1>{order.item}</h1>
      <p className="sub">{order.orderNumber}</p>
      {order.state === 'cancelled' && <p className="problem">This order is cancelled.</p>}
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
    </>
  );
}
