import { AppSetting } from './db.ts';

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export interface GroqRuntimeSettings {
  model: string;
  modelSource: 'admin' | 'environment' | 'default';
  apiKeyConfigured: boolean;
}

export async function getGroqRuntimeSettings(): Promise<GroqRuntimeSettings> {
  const savedSettings = await AppSetting.findById('groq');
  const storedModel = savedSettings?.groqModel;
  if (storedModel !== undefined && typeof storedModel !== 'string') {
    throw new Error('Stored Groq model setting must be a string.');
  }

  const adminModel = typeof storedModel === 'string' ? storedModel.trim() : '';
  const environmentModel = process.env.GROQ_MODEL?.trim() || '';
  const model = adminModel || environmentModel || DEFAULT_GROQ_MODEL;

  return {
    model,
    modelSource: adminModel ? 'admin' : environmentModel ? 'environment' : 'default',
    apiKeyConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
  };
}

export async function saveGroqModelOverride(model: string): Promise<void> {
  const normalizedModel = model.trim();
  const existing = await AppSetting.findById('groq');
  if (existing) {
    await AppSetting.findByIdAndUpdate('groq', { groqModel: normalizedModel });
  } else {
    await AppSetting.create({ _id: 'groq', groqModel: normalizedModel });
  }
}
