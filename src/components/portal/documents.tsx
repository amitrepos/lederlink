import { addDocumentAction, shareDocumentAction } from '@/app/actions';
import { DOCUMENTS } from '@/domain/files';
import { berlinTime } from '@/domain/format';
import type { DocumentView } from '@/server/access/files';
import { ActionForm } from './action-form';

const Sharing = ({ document }: { document?: DocumentView }) => (
  <>
    <label className="checkbox">
      <input
        type="checkbox"
        name="sharedWithBrand"
        defaultChecked={document?.sharedWithBrand ?? false}
      />
      <span>
        The brand can open it. I checked that no factory or supplier name is in it, also not in
        hidden sheets, comments or the author name.
      </span>
    </label>
    <label className="checkbox">
      <input
        type="checkbox"
        name="sharedWithSupplier"
        defaultChecked={document?.sharedWithSupplier ?? false}
      />
      <span>
        The supplier can open it. I checked that no brand name is in it, also not in hidden sheets,
        comments or the author name.
      </span>
    </label>
  </>
);

function sharedWith({ sharedWithBrand, sharedWithSupplier }: DocumentView) {
  if (sharedWithBrand && sharedWithSupplier) return 'Brand and supplier can open it';
  if (sharedWithBrand) return 'The brand can open it';
  return sharedWithSupplier ? 'The supplier can open it' : 'Only staff can open it';
}

type Props = { orderNumber: string; documents: DocumentView[]; mayAdd: boolean };

/** Reports and other documents. Staff add them and decide who sees each one [R1, R3, I6]. */
export function Documents({ orderNumber, documents, mayAdd }: Props) {
  return (
    <section className="panel" aria-label="Documents">
      <h2>Reports and documents</h2>
      {documents.length === 0 && <p>No documents yet.</p>}
      <ul className="history">
        {documents.map((document) => (
          <li key={document.key}>
            <a href={`/portal/files/${document.key}`} download>
              {DOCUMENTS[document.kind]}
            </a>
            <small>
              Added {berlinTime(document.uploadedAt)}
              {document.name && `, ${document.name}`}
            </small>
            {mayAdd && (
              <details className="add">
                <summary>{sharedWith(document)}. Change</summary>
                <ActionForm action={shareDocumentAction.bind(null, document.key)} button="Save">
                  <Sharing document={document} />
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
      {mayAdd && (
        <details className="add">
          <summary>Add a document</summary>
          <ActionForm
            action={addDocumentAction.bind(null, orderNumber)}
            button="Add document"
            clear
          >
            <label>
              What is it?
              <select name="kind" required defaultValue="">
                <option value="">Choose</option>
                {Object.entries(DOCUMENTS).map(([kind, name]) => (
                  <option key={kind} value={kind}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              File (PDF, Word, Excel, email or image, up to 10 MB)
              <input
                type="file"
                name="file"
                required
                accept=".pdf,.doc,.docx,.xls,.xlsx,.eml,.msg,.jpg,.jpeg,.png,.webp"
              />
            </label>
            <Sharing />
          </ActionForm>
        </details>
      )}
    </section>
  );
}
