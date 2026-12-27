import { sendUpdateAction } from '@/app/actions';
import type { UpdateView } from '@/server/access/orders';
import { ActionForm } from './action-form';

type Props = {
  orderNumber: string;
  stage: { id: number; name: string };
  today: string;
  /** The update that was sent back, when this corrects one. */
  returned?: UpdateView;
  /** Not for a correction to a stage that was completed in the meantime. */
  canComplete?: boolean;
};

/** For suppliers, often on a phone in the factory [U1]. */
export function UpdateForm({ orderNumber, stage, today, returned, canComplete = true }: Props) {
  return (
    <ActionForm
      action={sendUpdateAction.bind(null, orderNumber, stage.id, returned?.id)}
      button={returned ? 'Send corrected update' : 'Send for checking'}
      clear
    >
      <label>
        What happened?
        <textarea
          name="note"
          rows={3}
          required
          maxLength={500}
          placeholder="For example: 700 of 900 pieces cut"
          defaultValue={returned?.note}
        />
      </label>
      <label>
        Date
        <input
          name="happenedOn"
          type="date"
          required
          defaultValue={returned?.happenedOn ?? today}
        />
      </label>
      <label>
        {returned
          ? 'Photos (add them again, up to 3, 10 MB each)'
          : 'Photos (optional, up to 3, 10 MB each)'}
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" multiple />
      </label>
      {canComplete && (
        <label className="checkbox">
          <input type="checkbox" name="completesStage" defaultChecked={returned?.completesStage} />
          <span>The stage “{returned?.stage ?? stage.name}” is complete</span>
        </label>
      )}
    </ActionForm>
  );
}
