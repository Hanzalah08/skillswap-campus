// Preserve the spelling of unfamiliar skills and acronyms supplied by the user.
const spellings = [
  'HTML', 'CSS', 'Java', 'JavaScript', 'TypeScript', 'React', 'React Native', 'Python',
  'C++', 'C#', 'PHP', 'Ruby', 'Rust', 'Swift', 'Kotlin', 'SQL', 'MySQL', 'PostgreSQL',
  'MongoDB', 'Node.js', 'Next.js', 'Vue', 'Angular', 'Tailwind CSS', 'Figma', 'Git',
  'GitHub', 'UI/UX', 'AI', 'ML', 'DSA', 'Docker', 'Linux', 'Flutter', 'Django',
  'Machine Learning', 'Data Science', 'Web Development', 'Excel', 'Photoshop',
];
const known = new Map(spellings.map(name => [name.toLowerCase(), name]));

export function skillName(value: unknown): string {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  return known.get(name.toLowerCase()) ?? name;
}

export function uniqueSkills(values: unknown[]): string[] {
  const names = new Map<string, string>();
  for (const value of values) {
    const name = skillName(value);
    const key = name.toLowerCase();
    if (name && !names.has(key)) names.set(key, name);
  }
  return [...names.values()];
}

export function skillCategory(name: string, fallback: string): string {
  if (/^java\b/i.test(name.trim())) return 'Programming';
  return fallback;
}

export function presentSkill<T extends { name: string; category: string; description?: string }>(skill: T) {
  const name = skillName(skill.name);
  const category = skillCategory(name, skill.category);
  let description = skill.description;
  if (description === 'Teaching ' + skill.name + ' through peer skill swaps.') {
    description = 'Teaching ' + name + ' through peer skill swaps.';
  } else if (description === 'Looking for a peer mentor to learn ' + skill.name + '.') {
    description = 'Looking for a peer mentor to learn ' + name + '.';
  }
  return { ...skill, name, category, description };
}
