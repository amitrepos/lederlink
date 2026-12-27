import type { Metadata } from 'next';
import Link from 'next/link';
import { createOrderAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { OrderFields } from '@/components/portal/order-fields';
import { orderChoices } from '@/server/orders';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'New order' };

export default async function NewOrderPage() {
  const choices = await orderChoices(await requireUserWho('editOrders'));
  return (
    <>
      <p className="back">
        <Link href="/portal/orders">All orders</Link>
      </p>
      <h1>New order</h1>
      <p className="sub">One item at one factory. The product type decides the stages.</p>
      <section className="panel">
        <ActionForm action={createOrderAction} button="Create order">
          <OrderFields choices={choices} />
        </ActionForm>
      </section>
    </>
  );
}
