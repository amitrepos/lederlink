'use server';

import { addDocument, sentFiles, shareDocument } from '@/server/files';
import {
  confirmImport,
  discardImport,
  importFile,
  importSheet,
  matchColumns,
  type Started,
} from '@/server/imports';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { type FormState, MAX_PASSWORD, MIN_PASSWORD } from '@/domain/form';
import { type CompanyKind, isCompanyKind, saveCompany } from '@/server/companies';
import { createOrder, setCancelled, updateOrder } from '@/server/orders';
import { choosePassword } from '@/server/links';
import { checkLogin } from '@/server/login';
import { endSession, requireUser, startSession } from '@/server/session';
import { addProductType, saveDealNews, saveRate, saveStages } from '@/server/setup';
import { returnUpdate, sendUpdate, verifyUpdate } from '@/server/updates';
import { createUser, newLink, setDisabled, updateUser } from '@/server/users';

// Anyone can call these directly. Each one reads the user from the login,
// and the functions in src/server check what that user may do.

const text = (form: FormData, name: string) => String(form.get(name) ?? '').slice(0, 1000);

export async function logInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim().toLowerCase();
  const password = text(form, 'password');
  // The last address is the one our own web server saw. Earlier ones can be made up [L4].
  const address = (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim();
  const result = await checkLogin(email, password, address ?? 'unknown');
  if (result === 'blocked') return { error: 'Too many attempts. Try again in 15 minutes.' };
  if (result === 'wrong' || !(await startSession(result)))
    return { error: 'The email or password is wrong.' };
  redirect('/portal');
}

export async function logOutAction(): Promise<void> {
  await endSession();
  redirect('/connect');
}

export async function choosePasswordAction(
  token: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const password = text(form, 'password');
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD)
    return { error: `Use ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.` };
  if (password !== text(form, 'repeat')) return { error: 'The two passwords are different.' };
  if (!(await choosePassword(String(token), password)))
    return { error: 'This link no longer works. Ask us for a new one.' };
  redirect('/connect?saved=1');
}

export async function createUserAction(_: FormState, form: FormData): Promise<FormState> {
  const result = await createUser(await requireUser(), Object.fromEntries(form));
  revalidatePath('/portal', 'layout');
  return result;
}

export async function updateUserAction(id: number, _: FormState, form: FormData) {
  const result = await updateUser(await requireUser(), Number(id), Object.fromEntries(form));
  revalidatePath('/portal', 'layout');
  return result;
}

export async function setDisabledAction(id: number, disabled: boolean): Promise<FormState> {
  const result = await setDisabled(await requireUser(), Number(id), Boolean(disabled));
  revalidatePath('/portal', 'layout');
  return result;
}

export async function newLinkAction(id: number): Promise<FormState> {
  return newLink(await requireUser(), Number(id));
}

export async function saveCompanyAction(
  kind: CompanyKind,
  id: number | undefined,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const admin = await requireUser();
  if (!isCompanyKind(kind)) throw new Error('Unknown kind of company');
  const result = await saveCompany(
    admin,
    kind,
    id === undefined ? undefined : Number(id),
    Object.fromEntries(form),
  );
  revalidatePath('/portal', 'layout');
  return result;
}

/** After every change, all portal pages read their data again. */
async function refreshed(result: Promise<FormState>): Promise<FormState> {
  const state = await result;
  revalidatePath('/portal', 'layout');
  return state;
}

export async function createOrderAction(_: FormState, form: FormData): Promise<FormState> {
  const result = await createOrder(await requireUser(), Object.fromEntries(form));
  if ('error' in result) return result;
  revalidatePath('/portal', 'layout');
  redirect(`/portal/orders/${result.orderNumber}`);
}

export async function updateOrderAction(orderNumber: string, _: FormState, form: FormData) {
  const user = await requireUser();
  return refreshed(updateOrder(user, String(orderNumber), Object.fromEntries(form)));
}

export async function setCancelledAction(orderNumber: string, cancelled: boolean) {
  return refreshed(setCancelled(await requireUser(), String(orderNumber), Boolean(cancelled)));
}

export async function sendUpdateAction(
  orderNumber: string,
  stageId: number,
  replaces: number | undefined,
  _: FormState,
  form: FormData,
) {
  const target = {
    orderNumber: String(orderNumber),
    stageId: Number(stageId),
    replaces: replaces === undefined ? undefined : Number(replaces),
  };
  const photos = sentFiles(form.getAll('photo'));
  return refreshed(sendUpdate(await requireUser(), target, Object.fromEntries(form), photos));
}

export async function verifyUpdateAction(id: number) {
  return refreshed(verifyUpdate(await requireUser(), Number(id)));
}

export async function returnUpdateAction(id: number, _: FormState, form: FormData) {
  return refreshed(returnUpdate(await requireUser(), Number(id), Object.fromEntries(form)));
}

export async function saveStagesAction(productTypeId: number, _: FormState, form: FormData) {
  const lists = {
    names: form.getAll('name'),
    days: form.getAll('day'),
    seen: form.get('seen') ?? undefined,
  };
  return refreshed(saveStages(await requireUser(), Number(productTypeId), lists));
}

export async function addProductTypeAction(_: FormState, form: FormData) {
  return refreshed(addProductType(await requireUser(), Object.fromEntries(form)));
}

export async function saveRateAction(id: number, _: FormState, form: FormData) {
  const values = {
    ...Object.fromEntries(form),
    sourceNames: form.getAll('sourceName'),
    sourceUrls: form.getAll('sourceUrl'),
  };
  return refreshed(saveRate(await requireUser(), Number(id), values));
}

export async function saveDealNewsAction(_: FormState, form: FormData) {
  return refreshed(saveDealNews(await requireUser(), Object.fromEntries(form)));
}

export async function addDocumentAction(orderNumber: string, _: FormState, form: FormData) {
  const user = await requireUser();
  const sent = sentFiles(form.getAll('file'));
  return refreshed(addDocument(user, String(orderNumber), Object.fromEntries(form), sent));
}

export async function shareDocumentAction(key: string, _: FormState, form: FormData) {
  return refreshed(shareDocument(await requireUser(), String(key), Object.fromEntries(form)));
}

async function openPreview(started: Promise<Started>): Promise<FormState> {
  const result = await started;
  if (result.error !== undefined) return result;
  revalidatePath('/portal', 'layout');
  redirect(`/portal/import/${result.id}`);
}

export async function importFileAction(_: FormState, form: FormData) {
  const [file] = sentFiles(form.getAll('file'));
  return openPreview(importFile(await requireUser(), Object.fromEntries(form), file));
}

export async function importSheetAction(_: FormState, form: FormData) {
  return openPreview(importSheet(await requireUser(), Object.fromEntries(form)));
}

export async function matchColumnsAction(id: number, _: FormState, form: FormData) {
  return refreshed(matchColumns(await requireUser(), Number(id), Object.fromEntries(form)));
}

export async function confirmImportAction(id: number, _: FormState, form: FormData) {
  return refreshed(confirmImport(await requireUser(), Number(id), Object.fromEntries(form)));
}

export async function discardImportAction(id: number) {
  return refreshed(discardImport(await requireUser(), Number(id)));
}
