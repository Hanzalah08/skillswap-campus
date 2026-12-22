import { User } from '../config/db.ts';

export type HiddenDemoAccount = {
  _id?: unknown;
  id?: unknown;
  name?: unknown;
  email?: unknown;
};

function readConfiguredValues(...names: string[]): string[] {
  const values = new Set<string>();

  for (const name of names) {
    const raw = process.env[name]?.trim();
    if (!raw) continue;

    for (const value of raw.split(/[,;\n]/)) {
      const normalized = value.trim().toLowerCase();
      if (normalized) values.add(normalized);
    }
  }

  return [...values];
}

export async function getHiddenDemoAccountIds(): Promise<Set<string>> {
  const ids = new Set(
    readConfiguredValues('HIDDEN_DEMO_ACCOUNT_IDS', 'HIDDEN_DEMO_IDS')
  );
  const emails = readConfiguredValues('HIDDEN_DEMO_ACCOUNT_EMAILS', 'HIDDEN_DEMO_EMAILS');

  if (emails.length === 0) {
    return ids;
  }

  const users = await User.find({});
  for (const user of Array.isArray(users) ? users : []) {
    const email = String(user.email ?? '').trim().toLowerCase();
    if (email && emails.includes(email)) {
      ids.add(String(user._id));
    }
  }

  return ids;
}

export function isHiddenDemoAccountId(
  value: unknown,
  hiddenDemoIds: ReadonlySet<string>
): boolean {
  if (value && typeof value === 'object' && '_id' in value) {
    return hiddenDemoIds.has(String((value as { _id: unknown })._id));
  }
  return hiddenDemoIds.has(String(value));
}

export function isHiddenDemoAccount(
  account: unknown,
  hiddenDemoIds?: ReadonlySet<string>
): boolean {
  if (!account || typeof account !== 'object') return false;

  const demoAccount = account as HiddenDemoAccount;
  const id = demoAccount._id ?? demoAccount.id;
  if (hiddenDemoIds && isHiddenDemoAccountId(id, hiddenDemoIds)) return true;

  const name = String(demoAccount.name ?? '').trim().toLowerCase();
  const email = String(demoAccount.email ?? '').trim().toLowerCase();
  const configuredNames = readConfiguredValues(
    'HIDDEN_DEMO_ACCOUNT_NAMES',
    'HIDDEN_DEMO_NAMES'
  );
  const configuredEmails = readConfiguredValues(
    'HIDDEN_DEMO_ACCOUNT_EMAILS',
    'HIDDEN_DEMO_EMAILS'
  );

  return (
    (name !== '' && configuredNames.includes(name)) ||
    (email !== '' && configuredEmails.includes(email))
  );
}

export function isHiddenDemoText(text: unknown): boolean {
  const value = String(text ?? '').toLowerCase();
  return (
    value.includes('[hidden demo]') ||
    value.includes('(hidden demo)')
  );
}