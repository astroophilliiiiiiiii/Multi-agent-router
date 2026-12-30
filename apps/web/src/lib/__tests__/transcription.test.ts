import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTranscriptionForm, transcribe } from '../transcription';

const audio = () => new File(['abc'], 'note.webm', { type: 'audio/webm' });

function formWith(fields: Record<string, string | File>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

afterEach(() => vi.unstubAllGlobals());

describe('parseTranscriptionForm', () => {
  it('defaults to whisper-1', () => {
    expect(parseTranscriptionForm(formWith({ file: audio() }))).toMatchObject({ ok: true, model: 'whisper-1' });
  });

  it('rejects a missing file, unknown model and bad language', () => {
    expect(parseTranscriptionForm(formWith({}))).toMatchObject({ ok: false, status: 400 });
    expect(parseTranscriptionForm(formWith({ file: audio(), model: 'x' }))).toMatchObject({ ok: false });
    expect(parseTranscriptionForm(formWith({ file: audio(), language: 'hindi!' }))).toMatchObject({ ok: false });
  });
});

describe('transcribe', () => {
  it('returns the provider text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ text: 'namaste' })));
    expect(await transcribe({ file: audio(), model: 'whisper-1' }, 'test-key')).toEqual({ ok: true, text: 'namaste' });
  });

  it('does not pass provider error details through', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('secret detail', { status: 401 })));
    const result = await transcribe({ file: audio(), model: 'whisper-1' }, 'test-key');
    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(JSON.stringify(result)).not.toContain('secret detail');
  });
});
