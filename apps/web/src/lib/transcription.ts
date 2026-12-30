// Speech-to-text through OpenAI's transcription API, using the caller's own OpenAI key.

const OPENAI_URL = 'https://api.openai.com/v1/audio/transcriptions';

/** OpenAI's upload limit. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export const TRANSCRIPTION_MODELS = ['whisper-1', 'gpt-4o-transcribe', 'gpt-4o-mini-transcribe'];

export type TranscriptionInput =
  | { ok: true; file: File; model: string; language?: string }
  | { ok: false; status: number; message: string };

export type TranscriptionResult =
  | { ok: true; text: string }
  | { ok: false; status: number; message: string };

export function parseTranscriptionForm(form: FormData): TranscriptionInput {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, status: 400, message: 'Send a non-empty audio file in the "file" field.' };
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return { ok: false, status: 413, message: 'Audio file is larger than 25 MB.' };
  }
  const model = form.get('model') || 'whisper-1';
  if (typeof model !== 'string' || !TRANSCRIPTION_MODELS.includes(model)) {
    return { ok: false, status: 400, message: `model must be one of: ${TRANSCRIPTION_MODELS.join(', ')}` };
  }
  const language = form.get('language');
  if (language && (typeof language !== 'string' || !/^[a-z]{2,3}$/.test(language))) {
    return { ok: false, status: 400, message: 'language must be a code such as "en" or "hi".' };
  }
  return { ok: true, file, model, ...(typeof language === 'string' && language ? { language } : {}) };
}

export async function transcribe(
  input: { file: File; model: string; language?: string },
  apiKey: string,
  signal?: AbortSignal,
): Promise<TranscriptionResult> {
  const body = new FormData();
  body.set('file', input.file, input.file.name);
  body.set('model', input.model);
  if (input.language) body.set('language', input.language);

  let res: Response;
  try {
    res = await fetch(OPENAI_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body,
      ...(signal ? { signal } : {}),
    });
  } catch {
    return { ok: false, status: 502, message: 'Could not reach the transcription provider.' };
  }

  // Provider error bodies can echo parts of the key, so they are not passed through.
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: 502, message: 'OpenAI rejected the stored API key. Check it in Settings.' };
    }
    if (res.status === 429) {
      return { ok: false, status: 429, message: 'OpenAI rate limit or quota reached.' };
    }
    if (res.status === 400) {
      return { ok: false, status: 400, message: 'OpenAI could not process this audio file.' };
    }
    return { ok: false, status: 502, message: 'Transcription failed at the provider.' };
  }

  const data = (await res.json().catch(() => null)) as { text?: unknown } | null;
  if (typeof data?.text !== 'string') {
    return { ok: false, status: 502, message: 'Unexpected response from the transcription provider.' };
  }
  return { ok: true, text: data.text };
}
