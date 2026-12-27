import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { updateOrderAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { OrderFields } from '@/components/portal/order-fields';
import { orderChoices, orderToEdit } from '@/server/orders';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Edit order' };

type Props = { params: Promise<{ number: string }> };

export default async function EditOrderPage({ params }: Props) {
  const user = await requireUserWho('editOrders');
  const order = await orderToEdit(user, (await params).number);
  if (!order || order.state === 'cancelled') notFound();
  return (
    <>
      <p className="back">
        <Link href={`/portal/orders/${order.orderNumber}`}>Back to {order.orderNumber}</Link>
      </p>
      <h1>Edit order</h1>
      <p className="sub">A new start date moves all planned dates with it.</p>
      <section className="panel">
        <ActionForm action={updateOrderAction.bind(null, order.orderNumber)} button="Save" clear>
          <OrderFields choices={await orderChoices(user, order)} order={order} />
        </ActionForm>
      </section>
    </>
  );
}
