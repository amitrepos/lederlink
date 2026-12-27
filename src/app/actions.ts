'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { type FormState, MAX_PASSWORD, MIN_PASSWORD } from '@/domain/form';
import { type CompanyKind, isCompanyKind, saveCompany } from '@/server/companies';
import { choosePassword } from '@/server/links';
import { checkLogin } from '@/server/login';
import { endSession, requireUser, startSession } from '@/server/session';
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
