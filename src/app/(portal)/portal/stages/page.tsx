import type { Metadata } from 'next';
import { addProductTypeAction, saveStagesAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { Seen } from '@/components/portal/seen';
import { StageList } from '@/components/portal/stage-list';
import { count } from '@/domain/format';
import { requireUserWho } from '@/server/session';
import { describe, listStages } from '@/server/setup';

export const metadata: Metadata = { title: 'Stages' };

export default async function StagesPage() {
  const types = await listStages(await requireUserWho('changeSetup'));
  return (
    <>
      <h1>Stages</h1>
      <p className="sub">
        Each product type has its own list. Changes apply to new orders only. An order counts as
        shipped when its last stage is complete.
      </p>
      <section className="panel">
        {types.map(({ id, name, stages }) => (
          <details key={id}>
            <summary>
              <b>{name}</b> {count(stages.length, 'stage')}
            </summary>
            <ActionForm action={saveStagesAction.bind(null, id)} button="Save stages" clear>
              <Seen value={describe(stages)} />
              <StageList stages={stages} />
            </ActionForm>
          </details>
        ))}
        <details className="add">
          <summary>Add a product type</summary>
          <ActionForm action={addProductTypeAction} button="Add product type" clear>
            <label>
              Name
              <input name="name" required maxLength={60} autoComplete="off" />
            </label>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
