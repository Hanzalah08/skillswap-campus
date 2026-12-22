import { z } from 'zod';
import { getGroqRuntimeSettings } from '../config/runtimeSettings.ts';

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const REQUEST_TIMEOUT_MS = 90_000;

export class AiServiceError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface StudentContext {
  name: string;
  department: string;
  semester: number;
  skillsToTeach: string[];
  skillsToLearn: string[];
}

type JsonSchema = Record<string, unknown>;

const skillRecommendationsSchema = z.object({
  recommendations: z.array(
    z.object({
      name: z.string(),
      category: z.string(),
      direction: z.enum(['teach', 'learn']),
      difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
      reason: z.string(),
    })
  ),
});

const matchExplanationSchema = z.object({
  headline: z.string(),
  synergySummary: z.string(),
  sessionAgenda: z.array(z.string()),
  icebreakerPrompt: z.string(),
});

const profileBioSchema = z.string().trim().min(1);

function getApiKey(): string {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new AiServiceError(
      503,
      'AI Studio is unavailable because GROQ_API_KEY is not configured on the backend.'
    );
  }
  return apiKey;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getProviderError(rawBody: string): string | undefined {
  try {
    const payload: unknown = JSON.parse(rawBody) as unknown;
    if (!isRecord(payload)) {
      return undefined;
    }
    if (typeof payload.error === 'string') {
      return payload.error;
    }
    if (isRecord(payload.error) && typeof payload.error.message === 'string') {
      return payload.error.message;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function extractResponseText(payload: unknown): string {
  if (!isRecord(payload)) {
    throw new AiServiceError(502, 'Groq returned an invalid response.');
  }

  const choices = payload.choices;
  const firstChoice = Array.isArray(choices) ? choices[0] : undefined;
  const message = isRecord(firstChoice) ? firstChoice.message : undefined;
  const text = isRecord(message) && typeof message.content === 'string' ? message.content.trim() : '';
  if (!text) {
    throw new AiServiceError(502, 'Groq returned an empty response.');
  }
  return text;
}

async function generateText(
  systemInstruction: string,
  userPrompt: string,
  jsonSchema?: { name: string; schema: JsonSchema }
): Promise<string> {
  const apiKey = getApiKey();
  const { model } = await getGroqRuntimeSettings();
  let response: Response;

  try {
    response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userPrompt },
        ],
        ...(jsonSchema
          ? {
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: jsonSchema.name,
                  strict: true,
                  schema: jsonSchema.schema,
                },
              },
            }
          : {}),
      }),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      throw new AiServiceError(504, 'Groq AI took too long to respond. Please try again.');
    }
    throw new AiServiceError(502, 'Unable to connect to the Groq AI service.');
  }

  if (!response.ok) {
    let rawBody = '';
    try {
      rawBody = await response.text();
    } catch (err) {
      console.error('[Groq Chat Completions API] Failed to read error response body', {
        status: response.status,
        error: err,
      });
    }
    console.error('[Groq Chat Completions API] Non-OK response', {
      status: response.status,
      body: rawBody,
    });

    const providerError = getProviderError(rawBody);
    if (response.status === 429) {
      throw new AiServiceError(429, 'Groq rate limit reached. Please wait a moment and try again.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new AiServiceError(
        503,
        'Groq authentication failed. Verify the backend GROQ_API_KEY configuration.'
      );
    }
    if (response.status >= 500) {
      throw new AiServiceError(502, 'Groq AI is temporarily unavailable. Please try again.');
    }
    const safeProviderError = providerError
      ?.replace(apiKey, '[redacted]')
      .replace(/[\r\n\t]+/g, ' ')
      .slice(0, 240);
    throw new AiServiceError(
      502,
      `Groq rejected the AI request (HTTP ${response.status})${
        safeProviderError ? `: ${safeProviderError}` : '.'
      }`
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AiServiceError(502, 'Groq returned an invalid response.');
  }

  return extractResponseText(payload);
}

function parseGeneratedJson<T>(text: string, schema: z.ZodType<T>): T {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    throw new AiServiceError(502, 'Groq returned invalid structured data. Please try again.');
  }

  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AiServiceError(502, 'Groq returned incomplete structured data. Please try again.');
  }
  return parsed.data;
}

export async function recommendSkills(student: StudentContext) {
  const text = await generateText(
    'You are an academic and technical skill advisor for university students in Pakistan. Be concise, practical, and encouraging.',
    `Student profile at COMSATS University Islamabad, Wah Campus:
Name: ${student.name}
Department: ${student.department}, Semester: ${student.semester}
Currently teaches: ${student.skillsToTeach.join(', ') || 'None listed yet'}
Wants to learn: ${student.skillsToLearn.join(', ') || 'None listed yet'}

Recommend 5 high-value complementary skills they should learn next or offer to teach peers, tailored to university projects, internships, and peer skill-swapping. Return the recommendations in the requested JSON format.`,
    {
      name: 'skill_recommendations',
      schema: {
        type: 'object',
        properties: {
          recommendations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                category: { type: 'string' },
                direction: { type: 'string', enum: ['teach', 'learn'] },
                difficulty: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
                reason: { type: 'string' },
              },
              required: ['name', 'category', 'direction', 'difficulty', 'reason'],
              additionalProperties: false,
            },
            minItems: 5,
            maxItems: 5,
          },
        },
        required: ['recommendations'],
        additionalProperties: false,
      },
    }
  );

  return parseGeneratedJson(text, skillRecommendationsSchema).recommendations;
}

export async function explainPartnerMatch(
  me: StudentContext,
  partner: StudentContext,
  overlapDetails: { iCanLearn: string[]; iCanTeach: string[]; score: number }
) {
  const text = await generateText(
    'Keep the response structured, clear, and concise (under 200 words) with bulleted first-session steps.',
    `Explain why these two COMSATS Wah students are a strong peer skill-exchange match and propose a 45-minute first campus meetup agenda.

Student A (Me): ${me.name} (${me.department}, Sem ${me.semester})
- Teaches: ${me.skillsToTeach.join(', ') || 'None'}
- Wants to learn: ${me.skillsToLearn.join(', ') || 'None'}

Student B (Partner): ${partner.name} (${partner.department}, Sem ${partner.semester})
- Teaches: ${partner.skillsToTeach.join(', ') || 'None'}
- Wants to learn: ${partner.skillsToLearn.join(', ') || 'None'}

Computed match score: ${overlapDetails.score}%
Direct skill bridges:
- I can learn from partner: ${overlapDetails.iCanLearn.join(', ') || 'Adjacent skills'}
- I can teach partner: ${overlapDetails.iCanTeach.join(', ') || 'Adjacent skills'}`,
    {
      name: 'match_explanation',
      schema: {
        type: 'object',
        properties: {
          headline: { type: 'string' },
          synergySummary: { type: 'string' },
          sessionAgenda: { type: 'array', items: { type: 'string' } },
          icebreakerPrompt: { type: 'string' },
        },
        required: ['headline', 'synergySummary', 'sessionAgenda', 'icebreakerPrompt'],
        additionalProperties: false,
      },
    }
  );

  return parseGeneratedJson(text, matchExplanationSchema);
}

export async function generateLearningRoadmap(
  skillName: string,
  level: string,
  weeks = 4
) {
  const clampedWeeks = Math.max(2, Math.min(8, Number(weeks) || 4));
  const text = await generateText(
    'Design actionable weekly milestones suitable for peer-to-peer study sessions and campus project building.',
    `Create a practical ${clampedWeeks}-week peer-learning roadmap for a university student learning "${skillName}" starting at "${level}" level. Return exactly ${clampedWeeks} roadmap weeks in the requested JSON format.`,
    {
      name: 'learning_roadmap',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          weeks: {
            type: 'array',
            minItems: clampedWeeks,
            maxItems: clampedWeeks,
            items: {
              type: 'object',
              properties: {
                week: { type: 'integer', minimum: 1, maximum: clampedWeeks },
                focus: { type: 'string' },
                milestones: { type: 'array', items: { type: 'string' } },
                practiceTask: { type: 'string' },
              },
              required: ['week', 'focus', 'milestones', 'practiceTask'],
              additionalProperties: false,
            },
          },
        },
        required: ['title', 'summary', 'weeks'],
        additionalProperties: false,
      },
    }
  );

  const roadmapSchema = z.object({
    title: z.string(),
    summary: z.string(),
    weeks: z.array(
      z.object({
        week: z.number().int(),
        focus: z.string(),
        milestones: z.array(z.string()),
        practiceTask: z.string(),
      })
    ).length(clampedWeeks),
  });

  return parseGeneratedJson(text, roadmapSchema);
}

export async function chatAssistant(
  messages: Array<{ role: 'user' | 'model'; text: string }>,
  student: StudentContext
): Promise<string> {
  const historyText = messages
    .slice(-10)
    .map((message) => `${message.role === 'user' ? 'Student' : 'Advisor'}: ${message.text}`)
    .join('\n');

  const reply = await generateText(
    'You are the SkillSwap Campus Learning Advisor for COMSATS University Islamabad, Wah Campus. Help students with skill development, peer study strategies, FYP ideas, and tech/design career guidance. Keep answers practical, crisp, and formatted cleanly.',
    `Student context: ${student.name}, ${student.department} (Semester ${student.semester}), teaches [${student.skillsToTeach.join(', ')}], wants to learn [${student.skillsToLearn.join(', ')}].

Conversation:
${historyText}`
  );

  if (!reply) {
    throw new AiServiceError(502, 'Groq returned an empty answer. Please try again.');
  }
  return reply;
}

export async function generateProfileBio(student: StudentContext): Promise<string> {
  const text = await generateText(
    'Write a natural, confident 2-3 sentence university student profile bio for SkillSwap. Return only the bio text without quotes or prefixes.',
    `Student at COMSATS Wah:
Name: ${student.name}
Department: ${student.department}
Semester: ${student.semester}
Skills I can teach: ${student.skillsToTeach.join(', ') || 'General peer mentoring'}
Skills I want to learn: ${student.skillsToLearn.join(', ') || 'New technical & creative skills'}`
  );

  const bio = text.replace(/^["']|["']$/g, '').trim();
  const parsedBio = profileBioSchema.safeParse(bio);
  if (!parsedBio.success) {
    throw new AiServiceError(502, 'Groq returned an empty profile bio. Please try again.');
  }
  return parsedBio.data;
}
