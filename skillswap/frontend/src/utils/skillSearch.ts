export const COMMON_CAMPUS_SKILLS = [
  'HTML',
  'HTML & CSS',
  'CSS',
  'Tailwind CSS',
  'JavaScript',
  'TypeScript',
  'React & TypeScript',
  'React',
  'Next.js',
  'Node.js & Express',
  'Python',
  'Python Machine Learning',
  'PyTorch & Deep Learning',
  'Data Structures & C++',
  'Java',
  'C++',
  'SQL Query Optimization',
  'MongoDB Schema Design',
  'PostgreSQL',
  'Figma UI Systems',
  'Design Tokens & Accessibility',
  'UI/UX Design',
  'Docker & CI/CD',
  'Git & Linux Workflows',
  'Embedded C & Arduino',
  'Networking Fundamentals',
  'Linear Algebra & Calculus',
  'Technical Writing',
  'Flutter Mobile Dev',
  'Android Kotlin',
  'Cybersecurity & Kali Linux',
];

const SKILL_ALIASES: Record<string, string[]> = {
  html: ['html5', 'html & css'],
  css: ['css3', 'tailwind css', 'html & css'],
  js: ['javascript'],
  ts: ['typescript', 'react & typescript'],
  py: ['python', 'python machine learning'],
  cpp: ['c++', 'data structures & c++'],
  ml: ['machine learning', 'python machine learning'],
  dl: ['deep learning', 'pytorch & deep learning'],
  ai: ['artificial intelligence', 'pytorch & deep learning', 'python machine learning'],
  dsa: ['data structures & c++'],
  db: ['sql query optimization', 'mongodb schema design', 'postgresql'],
  mongo: ['mongodb schema design'],
  node: ['node.js & express'],
  nodejs: ['node.js & express'],
  react: ['react & typescript'],
  tailwind: ['tailwind css'],
  ui: ['ui/ux design', 'figma ui systems'],
  ux: ['ui/ux design', 'figma ui systems'],
  cicd: ['docker & ci/cd'],
  iot: ['embedded c & arduino'],
};

function damerauLevenshtein(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
    }
  }
  return dp[la][lb];
}

function sharedCharRatio(a: string, b: string): number {
  const setA = new Set(a.split(''));
  const setB = new Set(b.split(''));
  let common = 0;
  for (const ch of setA) {
    if (setB.has(ch)) common++;
  }
  return (2 * common) / (setA.size + setB.size);
}

function tokenize(str: string): string[] {
  return str
    .toLowerCase()
    .split(/[\s&,\/()]+/)
    .map((t) => t.replace(/^[.\-_:;'"!?]+|[.\-_:;'"!?]+$/g, ''))
    .filter(Boolean);
}

function compact(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9+#]/g, '');
}

function scoreToken(q: string, t: string): number {
  if (!q || !t) return 0;
  if (q === t) return 100;
  if (t.startsWith(q)) return q.length === 1 ? 86 : 92;

  const qc = compact(q);
  const tc = compact(t);
  if (qc && tc) {
    if (qc === tc) return 96;
    if (tc.startsWith(qc) && (qc.length >= 2 || t.startsWith(q))) return 89;
  }

  for (const alias of SKILL_ALIASES[q] || []) {
    if (alias === t || tokenize(alias).includes(t)) return 85;
  }

  if (q.length < 3) return 0;
  if (t.includes(q) || (qc.length >= 3 && tc.includes(qc))) return 74;

  if (q.length >= 4 && t.length > q.length && q[0] === t[0]) {
    if (
      damerauLevenshtein(q, t.slice(0, q.length)) <= 1 ||
      damerauLevenshtein(q, t.slice(0, q.length + 1)) <= 1
    ) {
      return 62;
    }
  }

  const qTarget = qc.length >= 3 ? qc : q;
  const tTarget = tc.length >= 3 ? tc : t;
  if (Math.abs(qTarget.length - tTarget.length) > 3) return 0;

  const maxLen = Math.max(qTarget.length, tTarget.length);
  const minLen = Math.min(qTarget.length, tTarget.length);
  const dist = damerauLevenshtein(qTarget, tTarget);

  if (maxLen <= 4) {
    return dist === 1 && minLen >= 3 && sharedCharRatio(qTarget, tTarget) >= 0.65 ? 68 : 0;
  }
  if (maxLen <= 7) {
    if (dist === 1) return 68;
    if (dist === 2 && minLen >= 5 && (qTarget[0] === tTarget[0] || sharedCharRatio(qTarget, tTarget) >= 0.6)) {
      return 54;
    }
    return 0;
  }
  const allowed = Math.min(3, Math.floor(maxLen / 3));
  if (dist <= allowed && (dist <= 1 || sharedCharRatio(qTarget, tTarget) >= 0.55)) {
    return dist <= 1 ? 70 : 56;
  }
  return 0;
}

export function normalizeSearchText(value: unknown): string {
  return String(value ?? '').trim();
}

export function scoreSkillLabel(query: unknown, label: unknown): number {
  const q = normalizeSearchText(query).toLowerCase();
  const t = normalizeSearchText(label).toLowerCase();
  if (!q || !t) return 0;
  if (q === t) return 100;
  if (t.startsWith(q)) return q.length === 1 ? 92 : 96;

  const qc = compact(q);
  const tc = compact(t);
  if (qc && tc) {
    if (qc === tc) return 97;
    if (tc.startsWith(qc) && (qc.length >= 2 || t.startsWith(q))) return 92;
  }

  for (const alias of SKILL_ALIASES[q] || []) {
    if (t === alias || t.includes(alias)) return 86;
  }

  const qTokens = tokenize(q);
  const tTokens = tokenize(t);
  if (qTokens.length === 0 || tTokens.length === 0) return 0;

  if (qTokens.length === 1) {
    const qt = qTokens[0];
    let best = 0;
    for (const tt of tTokens) {
      const s = scoreToken(qt, tt);
      if (s > best) best = s;
    }
    if (qt.length >= 3 && t.includes(qt)) best = Math.max(best, 76);
    return best;
  }

  let total = 0;
  let matched = 0;
  for (const qt of qTokens) {
    let bestToken = 0;
    for (const tt of tTokens) {
      const s = scoreToken(qt, tt);
      if (s > bestToken) bestToken = s;
    }
    if (bestToken > 0) {
      matched++;
      total += bestToken;
    }
  }
  return matched === qTokens.length ? Math.round(total / qTokens.length) : 0;
}

export interface SkillSuggestion {
  label: string;
  score: number;
  isFromDirectory: boolean;
  isTypoCorrection: boolean;
}

export function getSkillSuggestions(
  query: unknown,
  directoryNames: readonly unknown[] | null | undefined,
  limit = 7
): SkillSuggestion[] {
  const q = normalizeSearchText(query);
  if (!q) return [];

  const qLower = q.toLowerCase();
  const seen = new Map<string, SkillSuggestion>();

  const consider = (rawName: unknown, isFromDirectory: boolean) => {
    const name = normalizeSearchText(rawName);
    if (!name) return;
    const key = name.toLowerCase();
    const score = scoreSkillLabel(q, name);
    if (score <= 0) return;

    const existing = seen.get(key);
    const boosted = isFromDirectory ? score + 3 : score;
    const isDirect =
      key.startsWith(qLower) ||
      tokenize(key).some((tok) => tok.startsWith(qLower)) ||
      (qLower.length >= 3 && key.includes(qLower));

    if (!existing || boosted > existing.score) {
      seen.set(key, {
        label: name,
        score: boosted,
        isFromDirectory: isFromDirectory || Boolean(existing?.isFromDirectory),
        isTypoCorrection: !isDirect && qLower.length >= 3,
      });
    }
  };

  for (const name of Array.isArray(directoryNames) ? directoryNames : []) {
    consider(name, true);
  }
  for (const name of COMMON_CAMPUS_SKILLS) consider(name, false);

  return Array.from(seen.values())
    .sort((a, b) => b.score - a.score || a.label.length - b.label.length)
    .slice(0, limit);
}
