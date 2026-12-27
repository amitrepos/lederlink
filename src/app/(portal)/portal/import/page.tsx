import type { Metadata } from 'next';
import Link from 'next/link';
import { importFileAction, importSheetAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { berlinTime, count } from '@/domain/format';
import { sheetsAddress } from '@/server/google-sheets';
import { listImports } from '@/server/imports';
import { orderChoices } from '@/server/orders';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Import' };

const STATES = { preview: 'Not saved yet', confirmed: 'Saved', cancelled: 'Discarded' };

export default async function ImportPage() {
  const user = await requireUserWho('importOrders');
  const [{ brands }, imports] = await Promise.all([orderChoices(user), listImports(user)]);
  const address = sheetsAddress();
  const brand = (
    <label>
      Brand
      <select name="brandId" required defaultValue="">
        <option value="">Choose</option>
        {brands.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <h1>Import orders</h1>
      <p className="sub">
        Use a table with one order per row and the column names on top. You see a preview first, and
        nothing is saved until you confirm it.
      </p>
      <section className="panel" aria-label="From Excel or CSV">
        <h2>From Excel or CSV</h2>
        <ActionForm action={importFileAction} button="Show preview">
          {brand}
          <label>
            File (.xlsx or .csv, up to 10 MB and 500 rows)
            <input type="file" name="file" required accept=".xlsx,.csv" />
          </label>
        </ActionForm>
      </section>
      <section className="panel" aria-label="From Google Sheets">
        <h2>From Google Sheets</h2>
        {address ? (
          <>
            <p>
              Ask the brand to share its sheet with <b>{address}</b> as a viewer. Lederlink only
              reads it.
            </p>
            <ActionForm action={importSheetAction} button="Read sheet">
              {brand}
              <label>
                Link of the sheet
                <input
                  type="url"
                  name="link"
                  required
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                />
              </label>
            </ActionForm>
          </>
        ) : (
          <p>
            Not set up yet. Ask the person who looks after the website. Until then, download the
            sheet as an Excel file and import that.
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Latest imports</h2>
        {imports.length === 0 && <p>No imports yet.</p>}
        <ul className="history">
          {imports.map(({ import: item, brand: name, createdBy }) => (
            <li key={item.id}>
              <Link href={`/portal/import/${item.id}`}>{item.sourceName}</Link>
              <small>
                {name}, {createdBy}, {berlinTime(item.createdAt)}
              </small>
              <b className={item.state === 'preview' ? 'warning' : undefined}>
                {STATES[item.state]}
                {item.state === 'confirmed' &&
                  `: ${count(item.rowsNew, 'new order')}, ${item.rowsChanged} changed, ${item.rowsFailed} left out`}
              </b>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
