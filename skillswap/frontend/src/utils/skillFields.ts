import { uniqueSkills } from '../../../shared/skills.ts';
export interface NormalizedSkillFields {
  skillsToTeach: string[];
  skillsToLearn: string[];
  teachSkills: string[];
  learnSkills: string[];
  canTeach: string[];
  wantsToLearn: string[];
}

export interface NormalizedUserFields extends NormalizedSkillFields {
  _id: string;
  id: string;
  name: string;
  fullName: string;
  department: string;
  semester: number;
  rating: number;
  reviewCount: number;
  avgRating: number;
  ratingCount: number;
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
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

export function normalizeSkillFields<T>(value: T): T & NormalizedSkillFields {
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
  } as T & NormalizedSkillFields;
}

export function normalizeUserFields<T>(
  value: T
): T & NormalizedUserFields {
  const normalized = normalizeSkillFields(value);
  const record = toRecord(normalized);
  const id = String(record._id || record.id || '').trim();
  const name = readName(record) || 'Student';
  const department = String(record.department ?? '');
  const semester = readSemester(record.semester) ?? 4;
  const rating = Number(record.rating ?? record.avgRating) || 0;
  const reviewCount = Number(record.reviewCount ?? record.ratingCount) || 0;
  return {
    ...normalized,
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
  } as T & NormalizedUserFields;
}

export function normalizeMatchSkillFields<T>(
  value: T
): T & NormalizedUserFields & { user: NormalizedUserFields } {
  const record = toRecord(value);
  const rawUser = toRecord(record.user);
  const normalizedUser = normalizeUserFields(rawUser);
  const topTeach = readSkillList(record, ['canTeach', 'teachSkills', 'skillsToTeach']);
  const topLearn = readSkillList(record, ['wantsToLearn', 'learnSkills', 'skillsToLearn']);
  const skillsToTeach = topTeach?.length ? topTeach : normalizedUser.skillsToTeach;
  const skillsToLearn = topLearn?.length ? topLearn : normalizedUser.skillsToLearn;
  const id = String(
    record.id || record._id || normalizedUser.id || normalizedUser._id || ''
  ).trim();
  const name = readName(record) || normalizedUser.name;
  const department = String(record.department ?? normalizedUser.department ?? '');
  const semester = readSemester(record.semester) ?? normalizedUser.semester;
  const rating = Number(record.rating ?? record.avgRating ?? normalizedUser.rating) || 0;
  const reviewCount =
    Number(record.reviewCount ?? record.ratingCount ?? normalizedUser.reviewCount) || 0;
  const user = normalizeUserFields({
    ...rawUser,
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
    skillsToTeach,
    skillsToLearn,
  });

  return {
    ...record,
    id,
    _id: id,
    name,
    fullName: name,
    department,
    semester,
    rating,
    reviewCount,
    avgRating: rating,
    ratingCount: reviewCount,
    skillsToTeach,
    skillsToLearn,
    teachSkills: skillsToTeach,
    learnSkills: skillsToLearn,
    canTeach: skillsToTeach,
    wantsToLearn: skillsToLearn,
    user,
  } as T & NormalizedUserFields & { user: NormalizedUserFields };
}

export function safeJoin(value: unknown, separator: string): string {
  return Array.isArray(value) ? value.join(separator) : '';
}
