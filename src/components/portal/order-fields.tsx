import { Seen } from './seen';
import type { OrderChoices } from '@/server/orders';

type Choice = { id: number; name: string };
type Props = {
  choices: OrderChoices;
  /** Empty for a new order. */
  order?: {
    item: string;
    brandPoNumber: string;
    quantity: number;
    startDate: string;
    brandId: number;
    factoryId: number;
    hasUpdates: boolean;
    seen: string;
  };
};

const Select = (props: { label: string; name: string; list: Choice[]; current?: number }) => (
  <label>
    {props.label}
    <select name={props.name} required defaultValue={props.current ?? ''}>
      <option value="">Choose</option>
      {props.list.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  </label>
);

export function OrderFields({ choices, order }: Props) {
  return (
    <>
      {order && <Seen value={order.seen} />}
      {order?.hasUpdates ? (
        <p>Brand and factory are fixed, because the supplier has already reported progress.</p>
      ) : (
        <>
          <Select label="Brand" name="brandId" list={choices.brands} current={order?.brandId} />
          <Select
            label="Factory"
            name="factoryId"
            list={choices.factories}
            current={order?.factoryId}
          />
        </>
      )}
      {!order && <Select label="Product type" name="productTypeId" list={choices.productTypes} />}
      <label>
        Item
        <input name="item" required maxLength={200} defaultValue={order?.item} />
      </label>
      <label>
        Purchase order number of the brand (optional)
        <input name="brandPoNumber" maxLength={100} defaultValue={order?.brandPoNumber} />
      </label>
      <label>
        Quantity, in pieces
        <input
          name="quantity"
          type="number"
          inputMode="numeric"
          required
          min={1}
          max={10_000_000}
          defaultValue={order?.quantity}
        />
      </label>
      <label>
        Start date
        <input name="startDate" type="date" required defaultValue={order?.startDate} />
      </label>
    </>
  );
}
