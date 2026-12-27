import { saveCompanyAction } from '@/app/actions';
import type { CompanyKind } from '@/server/companies';
import { ActionForm } from './action-form';

type Props = {
  kind: CompanyKind;
  /** Empty when adding a new one. */
  company?: { id: number; name: string; country: string; active: boolean } & Record<
    string,
    unknown
  >;
  supplierId?: number;
};

const EXTRA = {
  brand: [
    { name: 'contactName', label: 'Contact person' },
    { name: 'contactEmail', label: 'Contact email', type: 'email' },
  ],
  supplier: [
    { name: 'contactName', label: 'Contact person' },
    { name: 'contactPhone', label: 'Contact phone', type: 'tel' },
  ],
  factory: [{ name: 'city', label: 'City', required: true }],
};
const OFF = {
  brand: 'Its users cannot log in while it is switched off.',
  supplier: 'Its users cannot log in while it is switched off.',
  factory: 'It gets no new orders while it is switched off.',
};

export function CompanyForm({ kind, company, supplierId }: Props) {
  const fields = [
    { name: 'name', label: 'Name', required: true },
    ...EXTRA[kind],
    { name: 'country', label: 'Country', required: true },
  ];
  return (
    <ActionForm
      action={saveCompanyAction.bind(null, kind, company?.id)}
      button={company ? 'Save' : `Add ${kind}`}
      clear={!company}
    >
      {supplierId && <input type="hidden" name="supplierId" value={supplierId} />}
      {fields.map(({ label, ...field }) => (
        <label key={field.name}>
          {label}
          <input
            maxLength={100}
            autoComplete="off"
            defaultValue={company && String(company[field.name])}
            {...field}
          />
        </label>
      ))}
      <label className="checkbox">
        <input type="checkbox" name="active" defaultChecked={company?.active ?? true} />
        <span>Active. {OFF[kind]}</span>
      </label>
    </ActionForm>
  );
}
