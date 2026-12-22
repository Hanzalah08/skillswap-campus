import { skillCategory } from '../../shared/skills.ts';
export const SKILL_ALIASES: Record<string, string[]> = {
  html: ['html5', 'html & css', 'markup'],
  html5: ['html', 'html & css'],
  css: ['css3', 'tailwind css', 'html & css'],
  css3: ['css', 'tailwind css'],
  js: ['javascript', 'ecmascript'],
  javascript: ['js', 'ecmascript'],
  ts: ['typescript'],
  typescript: ['ts'],
  py: ['python'],
  python: ['py'],
  cpp: ['c++', 'cplusplus', 'data structures & c++'],
  'c++': ['cpp', 'cplusplus'],
  cs: ['c#', 'csharp'],
  'c#': ['cs', 'csharp'],
  ml: ['machine learning', 'python machine learning'],
  dl: ['deep learning', 'pytorch & deep learning'],
  ai: ['artificial intelligence', 'pytorch', 'machine learning', 'deep learning'],
  nlp: ['natural language processing'],
  cv: ['computer vision'],
  dsa: ['data structures', 'algorithms', 'data structures & c++'],
  ds: ['data structures', 'data science'],
  db: ['database', 'databases', 'sql', 'mongodb', 'postgresql', 'mysql'],
  sql: ['mysql', 'postgresql', 'sqlite', 'sql query optimization'],
  nosql: ['mongodb'],
  mongo: ['mongodb', 'mongodb schema design'],
  postgres: ['postgresql'],
  node: ['node.js', 'nodejs', 'node.js & express'],
  nodejs: ['node.js', 'node', 'node.js & express'],
  react: ['reactjs', 'react.js', 'react & typescript'],
  reactjs: ['react', 'react & typescript'],
  next: ['next.js', 'nextjs'],
  nextjs: ['next.js', 'next'],
  vue: ['vuejs', 'vue.js'],
  tailwind: ['tailwind css', 'tailwindcss'],
  ui: ['ui/ux', 'figma', 'figma ui systems', 'design tokens'],
  ux: ['ui/ux', 'figma', 'figma ui systems'],
  cicd: ['ci/cd', 'docker & ci/cd', 'devops'],
  'ci/cd': ['cicd', 'docker & ci/cd', 'devops'],
  iot: ['embedded', 'arduino', 'embedded c & arduino'],
  oop: ['object oriented programming'],
};

export function damerauLevenshtein(a: string, b: string): number {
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
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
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

export function scoreTokenMatch(queryToken: unknown, targetToken: unknown): number {
  const q = String(queryToken ?? '').toLowerCase().trim();
  const t = String(targetToken ?? '').toLowerCase().trim();
  if (!q || !t) return 0;

  if (q === t) return 100;

  // Word-start prefix match (works for 1+ chars: 'h' -> 'html', 'py' -> 'python')
  if (t.startsWith(q)) {
    return q.length === 1 ? 86 : 92 - Math.min(10, Math.floor((t.length - q.length) / 3));
  }

  // Punctuation-compact prefix match ('nodejs' -> 'node.js', 'cicd' -> 'ci/cd')
  const qc = compact(q);
  const tc = compact(t);
  if (qc && tc) {
    if (qc === tc) return 96;
    if (tc.startsWith(qc) && (qc.length >= 2 || t.startsWith(q))) return 89;
  }

  // Alias match (works for 2+ char acronyms like 'js', 'ts', 'ml', 'ai', 'cpp', 'dsa')
  const aliases = SKILL_ALIASES[q] || [];
  for (const alias of aliases) {
    const aliasWords = tokenize(alias);
    if (alias === t || aliasWords.includes(t)) return 85;
  }

  // Do not run substring or edit-distance fuzzy matching on 1-2 character queries
  // so 'h' only matches words starting with 'h' (e.g. HTML), not 'Python' or 'Math'.
  if (q.length < 3) {
    return 0;
  }

  // Mid-word substring match for 3+ char queries (e.g. 'script' -> 'TypeScript')
  if (t.includes(q) || (qc.length >= 3 && tc.includes(qc))) {
    return 74;
  }

  // Typo-tolerant prefix match for partial words >= 4 chars (e.g. 'reak' -> 'react', 'pyto' -> 'python')
  if (q.length >= 4 && t.length > q.length && q[0] === t[0]) {
    const prefixSameLen = t.slice(0, q.length);
    const prefixPlusOne = t.slice(0, q.length + 1);
    if (
      damerauLevenshtein(q, prefixSameLen) <= 1 ||
      damerauLevenshtein(q, prefixPlusOne) <= 1
    ) {
      return 62;
    }
  }

  // Damerau-Levenshtein spelling mistake match (handles swaps like 'htlm'->'html', missing/extra/wrong chars)
  const qTarget = qc.length >= 3 ? qc : q;
  const tTarget = tc.length >= 3 ? tc : t;
  if (Math.abs(qTarget.length - tTarget.length) > 3) return 0;

  const maxLen = Math.max(qTarget.length, tTarget.length);
  const minLen = Math.min(qTarget.length, tTarget.length);
  const dist = damerauLevenshtein(qTarget, tTarget);

  if (maxLen <= 4) {
    // Allow 1 typo for 3-4 letter skills ('htlm'->'html', 'hmtl'->'html', 'gti'->'git', 'htl'->'html')
    if (dist === 1 && minLen >= 3 && sharedCharRatio(qTarget, tTarget) >= 0.65) {
      return 68;
    }
    return 0;
  }

  if (maxLen <= 7) {
    if (dist === 1) return 68;
    if (dist === 2 && minLen >= 5 && (qTarget[0] === tTarget[0] || sharedCharRatio(qTarget, tTarget) >= 0.6)) {
      return 54;
    }
    return 0;
  }

  // Longer skill tokens (8+ chars, e.g. 'javascript', 'typescript')
  const allowed = Math.min(3, Math.floor(maxLen / 3));
  if (dist <= allowed) {
    if (dist <= 1) return 70;
    if (dist === 2 && sharedCharRatio(qTarget, tTarget) >= 0.55) return 58;
    if (dist === 3 && qTarget[0] === tTarget[0] && sharedCharRatio(qTarget, tTarget) >= 0.65) return 46;
  }

  return 0;
}

export function scoreFieldMatch(query: unknown, fieldText: unknown): number {
  const q = String(query ?? '').trim().toLowerCase();
  const t = String(fieldText ?? '').trim().toLowerCase();
  if (!q || !t) return 0;

  if (q === t) return 100;
  if (t.startsWith(q)) {
    return q.length === 1 ? 90 : 96;
  }

  const qc = compact(q);
  const tc = compact(t);
  if (qc && tc) {
    if (qc === tc) return 97;
    if (tc.startsWith(qc) && (qc.length >= 2 || t.startsWith(q))) return 92;
  }

  // Whole-phrase alias match
  const phraseAliases = SKILL_ALIASES[q] || [];
  for (const alias of phraseAliases) {
    if (t === alias || t.includes(alias)) return 86;
  }

  // Whole-phrase fuzzy match for single-concept typo without spaces (e.g., 'machinelerning' vs 'machine learning')
  if (qc.length >= 5 && tc.length >= 5 && !q.includes(' ')) {
    const allowedWhole = qc.length >= 8 ? 2 : 1;
    const distWhole = damerauLevenshtein(qc, tc);
    if (distWhole <= allowedWhole && sharedCharRatio(qc, tc) >= 0.6) {
      return distWhole === 1 ? 72 : 58;
    }
  }

  const qTokens = tokenize(q);
  const tTokens = tokenize(t);
  if (qTokens.length === 0 || tTokens.length === 0) return 0;

  if (qTokens.length === 1) {
    const qt = qTokens[0];
    let best = 0;
    for (const tt of tTokens) {
      const s = scoreTokenMatch(qt, tt);
      if (s > best) best = s;
    }
    // Check substring on whole phrase for 3+ char single-word query
    if (qt.length >= 3 && t.includes(qt)) {
      best = Math.max(best, 76);
    }
    return best;
  }

  // Multi-word query: every query word should match at least one target token (or alias)
  let total = 0;
  let matchedCount = 0;
  for (const qt of qTokens) {
    let bestToken = 0;
    for (const tt of tTokens) {
      const s = scoreTokenMatch(qt, tt);
      if (s > bestToken) bestToken = s;
    }
    if (bestToken > 0) {
      matchedCount++;
      total += bestToken;
    }
  }

  if (matchedCount === qTokens.length) {
    return Math.round(total / qTokens.length);
  }
  if (q.length >= 3 && t.includes(q)) {
    return 76;
  }
  return 0;
}

export function skillsMatch(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left === right) return true;
  if ([a, b].some(name => /^java$/i.test(name.trim())) &&
      [a, b].some(name => /^javascript\b/i.test(name.trim()))) return false;
  return scoreFieldMatch(a, b) >= 54 || scoreFieldMatch(b, a) >= 54;
}

export function scoreSkillDoc(
  skill: {
    name?: unknown;
    tags?: unknown;
    category?: unknown;
    description?: unknown;
    owner?: { name?: unknown } | unknown;
  } | null | undefined,
  query: unknown
): number {
  const q = String(query ?? '').trim();
  if (!q) return 1;

  const safeSkill = skill && typeof skill === 'object' ? skill : {};
  const name = String(safeSkill.name ?? '');
  const tags = Array.isArray(safeSkill.tags) ? safeSkill.tags.map((t) => String(t ?? '')) : [];
  const category = String(safeSkill.category ?? '');
  const description = String(safeSkill.description ?? '');
  const ownerName =
    safeSkill.owner && typeof safeSkill.owner === 'object' && 'name' in safeSkill.owner
      ? String((safeSkill.owner as { name?: unknown }).name ?? '')
      : '';

  const nameScore = scoreFieldMatch(q, name);
  let tagScore = 0;
  for (const tag of tags) {
    const s = scoreFieldMatch(q, tag);
    if (s > tagScore) tagScore = s;
  }

  const categoryScore = q.length >= 2 ? scoreFieldMatch(q, category) * 0.65 : 0;
  const ownerScore = q.length >= 2 && ownerName ? scoreFieldMatch(q, ownerName) * 0.6 : 0;
  const descScore =
    q.length >= 3 && description.toLowerCase().includes(q.toLowerCase()) ? 32 : 0;

  return Math.max(nameScore, tagScore * 0.92, categoryScore, ownerScore, descScore);
}

export function inferSkillCategory(skillName: string): string {
  const n = skillName.trim().toLowerCase();
  const category = skillCategory(n, '');
  if (category) return category;
  if (/^(c\+\+|c#|rust|ruby|php|golang)$/.test(n)) return 'Programming';
  if (n === 'react native') return 'Mobile Dev';
  if (/(html|css|tailwind|react|next|vue|angular|javascript|typescript|node|express|web|frontend|backend)/.test(n)) {
    return 'Web Development';
  }
  if (/(python|machine learning|deep learning|pytorch|tensorflow|data science|ai|nlp|pandas)/.test(n)) {
    return 'AI & Data Science';
  }
  if (/(figma|ui|ux|design|photoshop|illustrator|prototype)/.test(n)) {
    return 'UI/UX Design';
  }
  if (/(flutter|react native|android|kotlin|swift|ios|mobile|arduino|embedded)/.test(n)) {
    return 'Mobile Dev';
  }
  if (/(docker|ci\/cd|devops|linux|cyber|security|network|kali|cloud)/.test(n)) {
    return 'Cybersecurity';
  }
  if (/(sql|mysql|postgres|mongo|database|redis|prisma)/.test(n)) {
    return 'Databases';
  }
  if (/(video|premiere|after effects|blender|3d|graphics|editing)/.test(n)) {
    return 'Graphics & Video';
  }
  if (/(math|calculus|algebra|physics|c\+\+|dsa|algorithm|data structure|discrete)/.test(n)) {
    return 'Academics & Math';
  }
  return 'Soft Skills';
}
