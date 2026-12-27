import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { type FormState, OUTDATED } from '@/domain/form';
import { todayInBerlin } from '@/domain/progress';
import { STARTING_STAGES } from '@/domain/stages';
import { allow, type SessionUser } from './access/allow';
import { currentDb, isDuplicate } from './db/client';
import { dutyRates, pageTexts, productTypes, simProducts, stageTemplates } from './db/schema';
import { record } from './history';
import { stamp } from './tokens';

/** Each product type with its stages [O2, O3]. */
export async function listStages(user: SessionUser) {
  allow(user, 'changeSetup');
  const db = currentDb();
  const [types, stages] = await Promise.all([
    db.select().from(productTypes).orderBy(asc(productTypes.name)),
    db.select().from(stageTemplates).orderBy(asc(stageTemplates.position)),
  ]);
  return types.map((type) => ({
    ...type,
    stages: stages
      .filter((stage) => stage.productTypeId === type.id)
      .map(({ name, plannedDay }) => ({ name, plannedDay })),
  }));
}

const stageList = z
  .array(
    z.object({
      name: z.string().trim().min(1, 'Every stage needs a name').max(60, 'A name is too long'),
      plannedDay: z
        .string()
        .regex(/^\d{1,4}$/, 'Enter each planned day as a whole number')
        .transform(Number)
        .pipe(z.number().max(1000, 'A planned day can be at most 1,000')),
    }),
  )
  .min(1, 'Keep at least one stage')
  .max(30, 'Use at most 30 stages')
  .refine(
    (stages) => new Set(stages.map(({ name }) => name.toLowerCase())).size === stages.length,
    'Two stages have the same name',
  )
  .superRefine((stages, context) => {
    const wrong = stages.findIndex(
      ({ plannedDay }, i) => i > 0 && plannedDay < stages[i - 1]!.plannedDay,
    );
    if (wrong === -1) return;
    const [above, stage] = [stages[wrong - 1]!, stages[wrong]!];
    context.addIssue(
      `“${stage.name}” (day ${stage.plannedDay}) cannot be planned before “${above.name}” (day ${above.plannedDay}). Change one of the days`,
    );
  });

/** Also tells a form whether the list changed since it was opened. */
export const describe = (stages: { name: string; plannedDay: number }[]) =>
  stages.map(({ name, plannedDay }) => `${name} (day ${plannedDay})`).join(', ');

/** Only for new orders. Running orders keep the stages they started with [O4]. */
export async function saveStages(
  user: SessionUser,
  productTypeId: number,
  form: { names: unknown[]; days: unknown[]; seen?: unknown },
): Promise<FormState> {
  allow(user, 'changeSetup');
  const { success, data, error } = stageList.safeParse(
    form.names.map((name, i) => ({ name, plannedDay: form.days[i] })),
  );
  if (!success) return { error: error.issues[0]!.message };
  return currentDb().transaction(async (tx) => {
    const [type] = await tx
      .select()
      .from(productTypes)
      .where(eq(productTypes.id, productTypeId))
      .for('no key update');
    if (!type) return { error: 'This product type no longer exists' };
    const mine = eq(stageTemplates.productTypeId, type.id);
    const before = await tx
      .select()
      .from(stageTemplates)
      .where(mine)
      .orderBy(asc(stageTemplates.position));
    if (form.seen !== undefined && form.seen !== describe(before)) return OUTDATED;
    await tx.delete(stageTemplates).where(mine);
    await tx
      .insert(stageTemplates)
      .values(data.map((stage, i) => ({ ...stage, productTypeId: type.id, position: i + 1 })));
    await record(tx, {
      userId: user.id,
      action: `Changed the stages for ${type.name}`,
      tableName: 'stage_templates',
      rowId: type.id,
      before: { stages: describe(before) },
      after: { stages: describe(data) },
    });
    return { done: 'Saved. New orders use this list.' };
  });
}

const typeInput = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(60, 'The name is too long'),
});

/** A new product type starts with the standard list, ready to change [O6]. */
export async function addProductType(user: SessionUser, form: unknown): Promise<FormState> {
  allow(user, 'changeSetup');
  const { success, data, error } = typeInput.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  try {
    return await currentDb().transaction(async (tx) => {
      const [type] = await tx.insert(productTypes).values(data).returning();
      await tx.insert(stageTemplates).values(
        STARTING_STAGES.map((stage, i) => ({
          ...stage,
          productTypeId: type!.id,
          position: i + 1,
        })),
      );
      await record(tx, {
        userId: user.id,
        action: `Added product type ${data.name}`,
        tableName: 'product_types',
        rowId: type!.id,
      });
      return { done: `${data.name} was added` };
    });
  } catch (problem) {
    if (isDuplicate(problem)) return { error: 'This product type already exists' };
    throw problem;
  }
}

const percent = z
  .string()
  .trim()
  .regex(/^\d{1,3}([.,]\d{1,2})?$/, 'Enter a rate from 0 to 100, with at most two decimals')
  .transform((text) => Number(text.replace(',', '.')))
  .pipe(z.number().max(100, 'Enter a rate from 0 to 100'));
const rateInput = z.object({
  rateToday: percent,
  rateWithDeal: percent,
  reason: z.string().trim().min(1, 'Enter a reason').max(500, 'The reason is too long'),
  checked: z.literal('on').optional().transform(Boolean),
  seen: z.string().optional(),
  sources: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Every source needs a name').max(100, 'A name is too long'),
        // Shown as a link on the public website, so nothing but a normal web address.
        url: z.url({ protocol: /^https$/, error: 'A source link must start with https://' }),
      }),
    )
    .min(1, 'Enter at least one source')
    .max(6, 'Use at most 6 sources'),
});

export type RateForm = { sourceNames: unknown[]; sourceUrls: unknown[] } & Record<string, unknown>;

type SavedRate = Pick<
  typeof dutyRates.$inferSelect,
  'rateToday' | 'rateWithDeal' | 'reason' | 'sources' | 'checkedOn'
>;
/** Tells a form whether the rate changed since it was opened. */
export const rateStamp = ({ rateToday, rateWithDeal, reason, sources, checkedOn }: SavedRate) =>
  stamp([rateToday, rateWithDeal, reason, sources, checkedOn]);

/** A changed rate counts as unchecked until an admin says they checked it [S7]. */
export async function saveRate(user: SessionUser, id: number, form: RateForm): Promise<FormState> {
  allow(user, 'changeSetup');
  const sources = form.sourceNames
    .map((name, i) => ({ name, url: form.sourceUrls[i] }))
    .filter(({ name, url }) => name !== '' || url !== '');
  const { success, data, error } = rateInput.safeParse({ ...form, sources });
  if (!success) return { error: error.issues[0]!.message };
  const { checked, seen, ...values } = data;
  return currentDb().transaction(async (tx) => {
    const [rate] = await tx
      .select({ rate: dutyRates, product: simProducts.name })
      .from(dutyRates)
      .innerJoin(simProducts, eq(dutyRates.simProductId, simProducts.id))
      .where(eq(dutyRates.id, id))
      .for('no key update', { of: dutyRates });
    if (!rate) return { error: 'This rate no longer exists' };
    if (seen !== undefined && seen !== rateStamp(rate.rate)) return OUTDATED;
    const facts = ({ rateToday, rateWithDeal, reason, sources: links }: typeof values) => ({
      rateToday,
      rateWithDeal,
      reason,
      sources: links.map(({ name, url }) => `${name} ${url}`).join(', '),
    });
    const before = facts(rate.rate);
    const after = facts(values);
    const same = JSON.stringify(before) === JSON.stringify(after);
    const checkedOn = checked ? todayInBerlin() : same ? rate.rate.checkedOn : null;
    await tx
      .update(dutyRates)
      .set({ ...values, checkedOn })
      .where(eq(dutyRates.id, id));
    await record(tx, {
      userId: user.id,
      action: `Changed the duty rate for ${rate.product} from ${rate.rate.country}`,
      tableName: 'duty_rates',
      rowId: id,
      before: { ...before, checkedOn: rate.rate.checkedOn },
      after: { ...after, checkedOn },
    });
    return {
      done: checkedOn
        ? 'Saved. The website shows it now.'
        : 'Saved. The website shows it as not checked yet.',
    };
  });
}

const DEAL_NEWS = 'deal_news';
const newsInput = z.object({
  text: z.string().trim().min(1, 'Enter a text').max(600, 'Use at most 600 characters'),
  seen: z.string().optional(),
});

/** Public text: what is known about the EU-India agreement [S5]. */
export async function dealNews(): Promise<string> {
  const [row] = await currentDb().select().from(pageTexts).where(eq(pageTexts.name, DEAL_NEWS));
  return row!.text;
}

export async function saveDealNews(user: SessionUser, form: unknown): Promise<FormState> {
  allow(user, 'changeSetup');
  const { success, data, error } = newsInput.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  return currentDb().transaction(async (tx) => {
    const here = eq(pageTexts.name, DEAL_NEWS);
    const [before] = await tx.select().from(pageTexts).where(here).for('no key update');
    const { seen, text } = data;
    if (seen !== undefined && seen !== stamp(before!.text)) return OUTDATED;
    await tx.update(pageTexts).set({ text }).where(here);
    await record(tx, {
      userId: user.id,
      action: 'Changed the text about the EU-India agreement',
      tableName: 'page_texts',
      rowId: before!.id,
      before: { text: before!.text },
      after: { text },
    });
    return { done: 'Saved. The website shows it now.' };
  });
}
