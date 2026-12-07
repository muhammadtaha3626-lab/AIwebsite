-- Catalogue has no secrets. Allow service_role to maintain provider/model rows.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ai_provider_settings TO service_role;

-- Enable OpenAI / Gemini / Anthropic for AI Studio selection.
-- live_verified stays false until a real n8n generation succeeds (workflows 17 / 18 / 19),
-- except rows already live-verified are left unchanged by the OpenAI full model update below.

UPDATE public.ai_provider_settings
SET
  display_name = 'OpenAI GPT-4.1',
  enabled = true,
  integration_status = 'configured',
  live_verified = true,
  notes = 'Enabled and live-verified via n8n workflow 17.'
WHERE provider = 'openai'
  AND model = 'gpt-4.1';

UPDATE public.ai_provider_settings
SET
  display_name = 'OpenAI GPT-4.1 mini',
  enabled = true,
  integration_status = 'configured',
  live_verified = true,
  notes = 'Enabled and live-verified via n8n workflow 17.'
WHERE provider = 'openai'
  AND model = 'gpt-4.1-mini';

UPDATE public.ai_provider_settings
SET
  display_name = 'Gemini 2.0 Flash',
  enabled = true,
  integration_status = 'configured',
  live_verified = false,
  notes = 'Enabled for AI Studio selection. Bind Google Gemini credentials in n8n workflow 18 before claiming live success.'
WHERE provider = 'gemini'
  AND model = 'gemini-2.0-flash';

UPDATE public.ai_provider_settings
SET
  display_name = 'Gemini 1.5 Pro',
  enabled = true,
  integration_status = 'configured',
  live_verified = false,
  notes = 'Enabled for AI Studio selection. Bind Google Gemini credentials in n8n workflow 18 before claiming live success.'
WHERE provider = 'gemini'
  AND model = 'gemini-1.5-pro';

UPDATE public.ai_provider_settings
SET
  display_name = 'Claude Sonnet',
  enabled = true,
  integration_status = 'configured',
  live_verified = false,
  notes = 'Enabled for AI Studio selection. Bind Anthropic credentials in n8n workflow 19 before claiming live success.'
WHERE provider = 'anthropic'
  AND model = 'claude-sonnet-4-5';

UPDATE public.ai_provider_settings
SET
  display_name = 'Claude Haiku',
  enabled = true,
  integration_status = 'configured',
  live_verified = false,
  notes = 'Enabled for AI Studio selection. Bind Anthropic credentials in n8n workflow 19 before claiming live success.'
WHERE provider = 'anthropic'
  AND model = 'claude-haiku-4-5';
