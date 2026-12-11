-- 0194 · trying every AI feature on a free or cheap key before paying for one.
--
-- Two lists in earlier migrations name the services this app talks to, and a
-- row from the new one would be refused by each:
--
--   transcription_jobs.provider   (0127) 'openai' | 'fake'
--                                 + 'compat': speech-to-text at a
--                                 TRANSCRIBE_BASE_URL other than OpenAI's
--                                 (Groq's whisper, say)
--   health_checks.check_key       (0133) the services the operator page checks
--   health_incidents.check_key    + 'llm_compat': the OpenAI-compatible text
--                                 service at LLM_BASE_URL (LLM_PROVIDER=compat)
--
-- Each constraint is dropped and added again UNDER ITS OWN NAME, so the
-- refusal tests that find it by name (packages/db/test/constraints.test.ts)
-- still find it, and still see a value outside the list refused. The columns
-- are NOT NULL (0127, 0133), so an IN list over them is total: nothing gets in
-- as UNKNOWN.
--
-- Nothing else needed a migration. The image tables record any provider and
-- model as text (Cloudflare's pictures are `cloudflare` and `@cf/…`), and
-- `transcripts.transcribed_by` already takes `<provider>:<model>`.

ALTER TABLE "transcription_jobs" DROP CONSTRAINT "transcription_jobs_provider_valid";--> statement-breakpoint
ALTER TABLE "transcription_jobs" ADD CONSTRAINT "transcription_jobs_provider_valid"
	CHECK ("provider" IN ('openai','compat','fake'));--> statement-breakpoint

ALTER TABLE "health_checks" DROP CONSTRAINT "health_checks_key_valid";--> statement-breakpoint
ALTER TABLE "health_checks" ADD CONSTRAINT "health_checks_key_valid"
	CHECK ("check_key" IN ('database','redis','storage','smtp','anthropic','openai','llm_compat','razorpay','mail_outbox','jobs','backups'));--> statement-breakpoint

ALTER TABLE "health_incidents" DROP CONSTRAINT "health_incidents_key_valid";--> statement-breakpoint
ALTER TABLE "health_incidents" ADD CONSTRAINT "health_incidents_key_valid"
	CHECK ("check_key" IN ('database','redis','storage','smtp','anthropic','openai','llm_compat','razorpay','mail_outbox','jobs','backups'));
