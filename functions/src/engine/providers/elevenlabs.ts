import { ModelSpec, ProviderAdapter, ProviderResult, ProviderRunRequest } from '../types';
import { env, fetchBytes, NotConfiguredError, saveGeneratedFile } from '../http';

/**
 * ElevenLabs (clave ELEVENLABS_API_KEY, opcional ELEVENLABS_VOICE_ID).
 * Contrato: POST /v1/text-to-speech/{voice_id} → bytes de audio.
 * Pendiente de verificar con clave real; precio de lista orientativo.
 */
const KEY = 'ELEVENLABS_API_KEY';
const base = () => env('ELEVENLABS_BASE_URL') || 'https://api.elevenlabs.io';
// Voz por defecto de ElevenLabs. La de fábrica está en inglés: para el español de Weë
// conviene fijar ELEVENLABS_VOICE_ID con una voz del catálogo de la cuenta.
const DEFAULT_VOICE = '21m00Tcm4TlvDq8ikWAM';

// Precios oficiales de la API (elevenlabs.io/pricing/api, revisados el 2026-12-14): USD por 1 000 caracteres, iguales en
// pago por uso y en todos los planes. v3 y Multilingual v2 bajaron de 0.10 a 0.08; Flash/Turbo, de 0.05 a 0.04.
export const elevenlabsModels: ModelSpec[] = [
  { id: 'eleven_v3', provider: 'elevenlabs', capabilities: ['voice.tts'], quality: 5, speed: 3, cost: { unit: 'kchar', usd: 0.08 }, tags: ['máxima expresividad'], note: '70+ idiomas, hasta 5 000 caracteres por petición.', verified: false },
  { id: 'eleven_multilingual_v2', provider: 'elevenlabs', capabilities: ['voice.tts'], quality: 5, speed: 4, cost: { unit: 'kchar', usd: 0.08 }, note: '29 idiomas, hasta 10 000 caracteres por petición.', verified: false },
  { id: 'eleven_flash_v2_5', provider: 'elevenlabs', capabilities: ['voice.tts'], quality: 4, speed: 5, cost: { unit: 'kchar', usd: 0.04 }, tags: ['rápido', 'económico'], note: '32 idiomas, hasta 40 000 caracteres por petición.', verified: false },
];

export const elevenlabsAdapter: ProviderAdapter = {
  id: 'elevenlabs',
  name: 'ElevenLabs',
  modalities: ['voice'],
  models: elevenlabsModels,
  isConfigured: () => !!env(KEY),
  supports: (capability) => elevenlabsModels.some((m) => m.capabilities.includes(capability)),
  async run(request: ProviderRunRequest): Promise<ProviderResult> {
    const apiKey = env(KEY);
    if (!apiKey) throw new NotConfiguredError('elevenlabs', KEY);
    const { input, model, ctx } = request;
    const start = Date.now();
    const text = String(input.text ?? input.prompt ?? input.content ?? '').slice(0, 5000);
    const voiceId = String(input.voiceId ?? env('ELEVENLABS_VOICE_ID') ?? DEFAULT_VOICE);

    const { buffer } = await fetchBytes(`${base()}/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      provider: 'elevenlabs',
      method: 'POST',
      headers: { 'xi-api-key': apiKey, Accept: 'audio/mpeg' },
      timeoutMs: request.timeoutMs,
      body: { text, model_id: model.id, voice_settings: { stability: 0.5, similarity_boost: 0.75 } },
    });
    const url = await saveGeneratedFile(ctx.userId, buffer, 'audio/mpeg', 'voice');
    return { output: { kind: 'audio', url }, usage: { characters: text.length }, costUSD: (text.length / 1000) * model.cost.usd, latencyMs: Date.now() - start, model: model.id };
  },
};
