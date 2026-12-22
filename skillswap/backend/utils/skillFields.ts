import { uniqueSkills } from '../../shared/skills.ts';
export type SkillFieldAliases = {
  skillsToTeach: string[];
  skillsToLearn: string[];
  teachSkills: string[];
  learnSkills: string[];
  canTeach: string[];
  wantsToLearn: string[];
};

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const document = value as { toObject?: () => unknown };
  if (typeof document.toObject === 'function') {
    const plain = document.toObject();
    if (plain && typeof plain === 'object') return plain as Record<string, unknown>;
  }
  return value as Record<string, unknown>;
}

function readSkillList(
  record: Record<string, unknown>,
  aliases: string[]
): string[] | undefined {
  let emptyList: string[] | undefined;
  for (const alias of aliases) {
    const value = record[alias];
    if (Array.isArray(value)) {
      const skills = uniqueSkills(value);
      if (skills.length > 0) return skills;
      emptyList = skills;
    }
  }
  return emptyList;
}

function readName(record: Record<string, unknown>): string {
  const name =
    [record.name, record.fullName, record.displayName]
      .map((value) => String(value ?? '').trim())
      .find(Boolean) || '';
  const firstLast = [record.firstName, record.lastName]
    .map((value) => String(value ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return name || firstLast;
}

export function hasDisplayName(value: unknown): boolean {
  const name = readName(toRecord(value));
  return Boolean(name && name.toLocaleLowerCase() !== 'student');
}

function readSemester(value: unknown): number | undefined {
  const semester = Number(value);
  return Number.isInteger(semester) && semester >= 1 && semester <= 12
    ? semester
    : undefined;
}

export function normalizeSkillFields(value: unknown): Record<string, unknown> & SkillFieldAliases {
  const record = toRecord(value);
  const skillsToTeach =
    readSkillList(record, ['skillsToTeach', 'teachSkills', 'canTeach']) ?? [];
  const skillsToLearn =
    readSkillList(record, ['skillsToLearn', 'learnSkills', 'wantsToLearn']) ?? [];

  return {
    ...record,
    skillsToTeach,
    skillsToLearn,
    teachSkills: skillsToTeach,
    learnSkills: skillsToLearn,
    canTeach: skillsToTeach,
    wantsToLearn: skillsToLearn,
  };
}

export function normalizeUserFields(
  value: unknown
): Record<string, unknown> &
  SkillFieldAliases & {
    _id: string;
    id: string;
    name: string;
    fullName: string;
    department: string;
    semester: number;
    rating: number;
    reviewCount: number;
  } {
  const user = normalizeSkillFields(value);
  delete user.seedSource;
  const id = String(user._id || user.id || '');
  const name = readName(user) || 'Student';
  const department = String(user.department ?? '');
  const semester = readSemester(user.semester) ?? 4;
  const rating = Number(user.rating ?? user.avgRating) || 0;
  const reviewCount = Number(user.reviewCount ?? user.ratingCount) || 0;
  return {
    ...user,
    _id: id,
    id,
    name,
    fullName: name,
    department,
    semester,
    rating,
    reviewCount,
    avgRating: rating,
    ratingCount: reviewCount,
  };
}
