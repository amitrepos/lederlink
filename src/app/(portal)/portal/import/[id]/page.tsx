import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { confirmImportAction, discardImportAction, matchColumnsAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { Announcements } from '@/components/portal/announcements';
import { count, longDate, readId, shortDate, wholeNumber } from '@/domain/format';
import { FIELD_NAMES, IMPORT_FIELDS } from '@/domain/import-rows';
import { todayInBerlin } from '@/domain/progress';
import { findImport, type PreviewRow } from '@/server/imports';
import { orderChoices } from '@/server/orders';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Import preview' };

type Props = { params: Promise<{ id: string }> };

const RESULTS = {
  new: { text: 'New', className: 'good' },
  changed: { text: 'Changed', className: 'warning' },
  same: { text: 'Already there', className: undefined },
  error: { text: 'Error', className: 'problem' },
};

/** What needs a look comes first. The row numbers still lead to the file. */
const ORDER = ['error', 'changed', 'new', 'same'] as const;

const Choice = (props: {
  label: string;
  name: string;
  list: { id: number; name: string }[];
  current?: number;
}) => (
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

function Preview({ rows }: { rows: PreviewRow[] }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Preview of the rows">
      <table>
        <thead>
          <tr>
            {['Row', 'Result', 'Item', 'Purchase order', 'Quantity', 'Start date'].map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ORDER.flatMap((result) => rows.filter((row) => row.result === result)).map((row) => (
            <tr key={row.line}>
              <td>{row.line}</td>
              <td>
                <b className={RESULTS[row.result].className}>{RESULTS[row.result].text}</b>
                {'orderNumber' in row && ` ${row.orderNumber}`}
                {'productType' in row && ` ${row.productType}`}
                {'note' in row && row.note && <small>{row.note}</small>}
              </td>
              <td>{row.item}</td>
              <td>{row.brandPoNumber}</td>
              <td>{row.quantity !== undefined && wholeNumber(row.quantity)}</td>
              <td>{row.startDate && shortDate(row.startDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ImportPreviewPage({ params }: Props) {
  const user = await requireUserWho('importOrders');
  const id = readId((await params).id);
  const found = id ? await findImport(user, id) : undefined;
  if (!id || !found) notFound();
  const { import: item, brand, open } = found;
  const back = (
    <p className="back">
      <Link href="/portal/import">All imports</Link>
    </p>
  );
  const original = (
    <p className="original">
      <a href={`/portal/import/${id}/original`} download>
        Download the original
      </a>
    </p>
  );
  if (!open)
    return (
      <>
        {back}
        <h1>{item.sourceName}</h1>
        <p className="sub">
          {brand}.{' '}
          {item.confirmedAt
            ? `Saved: ${count(item.rowsNew, 'new order')}, ${item.rowsChanged} changed, ${item.rowsFailed} left out.`
            : 'Discarded. Nothing was saved.'}
        </p>
        {null}
        {/* At the same place as below, so its message stays when the page changes to this one. */}
        <Announcements>
          {original}
          <p>
            <Link className="button" href="/portal/orders">
              To the orders
            </Link>
          </p>
        </Announcements>
      </>
    );

  const { headers, example, columns, settings, preview } = open;
  const { factories, productTypes } = await orderChoices(user);
  const number = (result: PreviewRow['result']) =>
    preview!.rows.filter((row) => row.result === result).length;
  return (
    <>
      {back}
      <h1>{item.sourceName}</h1>
      <p className="sub">{brand}. Nothing is saved yet.</p>
      <section className="panel" aria-label="Match the columns">
        <h2>1. Match the columns</h2>
        <p>Choose the column for each field. It is remembered for this brand.</p>
        <ActionForm action={matchColumnsAction.bind(null, id)} button="Show preview">
          {FIELD_NAMES.map((field) => (
            <label key={field}>
              {IMPORT_FIELDS[field].label}
              {!IMPORT_FIELDS[field].required && ' (optional)'}
              <select
                name={field}
                required={IMPORT_FIELDS[field].required}
                defaultValue={columns[field] ?? ''}
              >
                <option value="">Not in this table</option>
                {headers.map((header, i) => {
                  const value = example[i];
                  const shown = value instanceof Date ? value.toISOString().slice(0, 10) : value;
                  return (
                    <option key={header} value={header}>
                      {header}
                      {shown !== null &&
                        shown !== undefined &&
                        `, e.g. ${String(shown).slice(0, 40)}`}
                    </option>
                  );
                })}
              </select>
            </label>
          ))}
          <Choice
            label="Factory for these orders"
            name="factoryId"
            list={factories}
            current={settings?.factoryId}
          />
          <Choice
            label="Product type, if the row has none"
            name="productTypeId"
            list={productTypes}
            current={settings?.productTypeId}
          />
          <label>
            Start date for new orders, if the row has none
            <input
              type="date"
              name="start"
              required
              defaultValue={settings?.startDate ?? todayInBerlin()}
            />
          </label>
        </ActionForm>
      </section>
      <Announcements>
        {preview && settings && (
          <section className="panel" aria-label="Check and save">
            <h2>2. Check and save</h2>
            <p>
              {number('new')} new, {number('changed')} changed, {number('same')} already there,{' '}
              {count(number('error'), 'error')}. New orders go to{' '}
              {factories.find((factory) => factory.id === settings.factoryId)?.name}. Without a
              start date they use {longDate(settings.startDate)}.
            </p>
            <Preview rows={preview.rows} />
            {number('new') + number('changed') === 0 ? (
              <p>
                {number('error') > 0
                  ? 'Nothing to save. Correct the file and import it again.'
                  : 'Nothing to save. All these orders are already there.'}
              </p>
            ) : (
              <ActionForm
                key={preview.seen}
                action={confirmImportAction.bind(null, id)}
                button={`Save ${count(number('new') + number('changed'), 'order')}`}
              >
                <input type="hidden" name="seen" value={preview.seen} />
                {number('error') > 0 && (
                  <label className="checkbox">
                    <input type="checkbox" name="leaveOut" />
                    <span>Leave out the {count(number('error'), 'row')} with errors</span>
                  </label>
                )}
              </ActionForm>
            )}
          </section>
        )}
        {original}
        <ActionForm
          action={discardImportAction.bind(null, id)}
          button="Discard this import"
          outline
        />
      </Announcements>
    </>
  );
}
