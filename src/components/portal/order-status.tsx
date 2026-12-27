import { count, shortDate } from '@/domain/format';
import type { Status } from '@/domain/progress';
import type { OrderView } from '@/server/access/orders';

export const WORDS: Record<Status, { text: string; className: string }> = {
  late: { text: 'Late', className: 'problem' },
  'at risk': { text: 'At risk', className: 'warning' },
  'on track': { text: 'On track', className: 'good' },
  shipped: { text: 'Shipped', className: 'good' },
};

/** Status, delay and shipping date in words, so it does not depend on colour. */
export function OrderStatus({ order }: { order: OrderView }) {
  if (order.state === 'cancelled') return <b className="problem">Cancelled</b>;
  const { status, delay, shipping } = order.progress;
  const { text, className } = WORDS[status];
  return (
    <span className="status">
      <b className={className}>
        {text}
        {status !== 'shipped' && delay > 0 && `, ${count(delay, 'day')}`}
      </b>
      <small>
        {status === 'shipped' ? 'Shipped' : 'Expected to ship'} {shortDate(shipping)}
      </small>
    </span>
  );
}

export function StageProgress({ order }: { order: OrderView }) {
  const { done, next } = order.progress;
  return (
    <span className="stage-progress">
      <progress
        max={order.stages.length}
        value={done}
        aria-label={`${done} of ${order.stages.length} stages complete`}
      />
      <small>
        {next
          ? `Now: ${next.name}, planned by ${shortDate(next.plannedDate)}`
          : 'All stages complete'}
      </small>
    </span>
  );
}
