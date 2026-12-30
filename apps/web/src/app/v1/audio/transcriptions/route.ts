import { NextRequest } from 'next/server';
import { LIMITS, budgetFor, overBudget, rateLimit } from '@/lib/limits';
import { ownerFromBearer } from '@/lib/router-keys';
import { getStore } from '@/lib/store';
import { MAX_AUDIO_BYTES, parseTranscriptionForm, transcribe } from '@/lib/transcription';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Room for the multipart boundaries and the other form fields.
const FORM_OVERHEAD_BYTES = 64 * 1024;

function oaiError(status: number, message: string, type = 'invalid_request_error') {
  return Response.json({ error: { message, type } }, { status });
}

export async function POST(req: NextRequest) {
  const owner = await ownerFromBearer(req.headers.get('authorization'));
  if (!owner) {
    return oaiError(401, 'Missing or invalid router API key. Create one in OmniRouter Settings.', 'authentication_error');
  }
  if (rateLimit('api', owner, LIMITS.api)) {
    return oaiError(429, 'Rate limit exceeded', 'rate_limit_error');
  }
  const budget = await budgetFor(owner);
  if (overBudget(budget)) {
    return oaiError(402, `Monthly spending limit of $${budget.capUsd!.toFixed(2)} reached.`, 'insufficient_quota');
  }
  // Refuse oversized uploads before reading them into memory.
  if (Number(req.headers.get('content-length')) > MAX_AUDIO_BYTES + FORM_OVERHEAD_BYTES) {
    return oaiError(413, 'Audio file is larger than 25 MB.');
  }

  const form = await req.formData().catch(() => null);
  if (!form) return oaiError(400, 'Request must be multipart/form-data.');
  const input = parseTranscriptionForm(form);
  if (!input.ok) return oaiError(input.status, input.message);

  const store = getStore();
  const credential = (await store.listCredentials(owner)).find((c) => c.provider === 'openai');
  const apiKey = credential ? await store.credentialSecret(owner, credential.id) : undefined;
  if (!apiKey) return oaiError(400, 'Add an OpenAI API key in Settings to use transcription.');

  const result = await transcribe(input, apiKey, req.signal);
  if (!result.ok) return oaiError(result.status, result.message, 'api_error');
  return Response.json({ text: result.text });
}
