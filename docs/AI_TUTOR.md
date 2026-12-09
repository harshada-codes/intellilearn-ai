# FR-07 AI Tutor

Open **AI Tutor** in the Student workspace at `/account/student/ai-tutor`. Approved adult pilot accounts can ask academic questions, request concept explanations, create revision notes, generate practice questions, and ask follow-ups. Each account can reopen, rename or delete its own conversations. Gemini replies are educational assistance and can contain errors.

## Prepare the local exam pilot

1. In a dedicated Google AI Studio project, verify the applicable terms and data-use settings, the project's actual billing tier and quota, and access to `gemini-3.5-flash-lite`. Keep project logging and optional data sharing off. Use a free-tier project for the approved non-personal demo. An operator must have separate developer approval before using a billing-enabled project. The application does not create keys, enable billing, or switch models. [Google terms](https://aistudio.google.com/docs/terms) · [Model](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) · [Project rate limits](https://aistudio.google.com/rate-limit) · [Data logging](https://aistudio.google.com/docs/logs-policy)
2. Use the loopback Supabase setup in the [README](../README.md). Run `npx.cmd --no-install supabase migration list` from the repository root and confirm `20261207181309` and `20261208194304` are present in the local database history. If either is pending, verify the loopback target and review the additive dry run before applying. A pending Tutor migration can cause **Tutor conversations could not be loaded**. Use a disposable local stack for synthetic accounts and data.
3. In a trusted PowerShell window, set the server process variables before starting Next.js. Manage Tutor eligibility under **Manage accounts** using the Student’s account row.

~~~powershell
$env:INTELLILEARN_TUTOR_PROVIDER_TIER = 'free-demo'
$env:GEMINI_TUTOR_MODEL = 'gemini-3.5-flash-lite'
Remove-Item Env:INTELLILEARN_TUTOR_ACADEMIC_CONTEXT -ErrorAction SilentlyContinue
$tutorKeyInput = Read-Host 'Gemini authorization API key' -AsSecureString
try {
  $env:GEMINI_API_KEY = [Net.NetworkCredential]::new('', $tutorKeyInput).Password
  npm.cmd run dev -- --hostname 127.0.0.1
} finally {
  Remove-Item Env:GEMINI_API_KEY -ErrorAction SilentlyContinue
  $tutorKeyInput.Dispose()
}
~~~

The key prompt is masked and keeps the literal key out of shell history. The key is available to the local server process while it runs. Keep actual values out of `.env.example`, Git, conversations, screenshots and logs. If an ignored `.env.local` carries Tutor settings, verify that it has no enabled academic-context flag before a demo. Keep the existing server-only `AUTH_RATE_LIMIT_SECRET` stable across pilot restarts. Tutor uses it to key request fingerprints and contextual history scope. Rotating it invalidates those fingerprints and leaves the saved transcript available locally. [Google authorization keys](https://aistudio.google.com/docs/api-key)

`free-demo` and `paid-approved` are operator attestations. The SDK does not determine the project's billing tier or data policy. Set `paid-approved` only after developer authorization for charges and verification of the project's data-use conditions. Also set `INTELLILEARN_TUTOR_ACADEMIC_CONTEXT=authorized-paid` only after specific institutional authorization for the minimal Student context. Either setting on its own leaves academic context disabled. Provider terms restrict use involving minors. An Administrator must independently verify that an active, email-confirmed Student is at least 18 before granting access. IntelliLearn records the approval and who granted it without collecting a date of birth or proof documents.

## Manage Student Tutor access

1. Sign in as Administrator and open **Manage accounts**. Expand **Review account** for an active Student.
2. Confirm the Student is at least 18 and approved for the pilot, then select **Grant AI Tutor access**. The Student can refresh AI Tutor in their existing session.
3. Select **Revoke AI Tutor access** to remove access. Regranting restores access to any unexpired conversations. Eligibility controls are separate from ordinary account approval and do not give the Administrator conversation access.

Migration `20261208194304` adds the private eligibility roster. Tutor checks it on both the page and protected database operations, including when it saves a reply. The original app no longer reads an environment allowlist. The model, key, provider tier, rate limits and restrictions on academic context continue to use the existing configuration.

## Data, privacy and failure behavior

- General is the default for each send. With authorized context enabled, the Student can select an owned current registration and separately request FR-06 guidance. The interface previews the information before Send. Node reloads the current registration and uses the existing FR-06 result. The provider receives only the subject name, semester number and, for `weak`, a short foundational-revision instruction. With requested weakness guidance and an unavailable target or evidence, the send uses General. A stale registration requires a new selection.
- The token-count and generation requests receive only the approved projection, the current question and bounded, completed pairs from the matching context scope. General mode excludes earlier context-assisted turns. A context change or changed FR-06 provenance prevents replay of the earlier projection. Both prompts and replayed text are checked for common private identifiers and known account identifiers. These checks are heuristic. Keep demo prompts non-personal and use synthetic data only in disposable environments.
- The provider service has no tools or record-writing capabilities. It requests a single structured Markdown reply, validates output and finish state, and exposes no raw provider error. The renderer permits ordinary headings, lists, quotations and code, escapes text, skips HTML and disables links and images. Validated shape does not establish factual correctness.
- Session, role and ownership checks cover all storage actions. A server-only RPC rechecks the actor and live session before reads and changes. Tables are private with RLS, and ordinary application sessions have no direct table grants. The app uses a 90-day rolling window from creation or the last accepted send. Rename and reads do not extend it. Expired conversations become inaccessible at the cutoff. The local database schedules the purge at 02:17 UTC while the database is running. Delete removes the conversation and all message rows in one transaction. Private usage receipts contain no transcript and expire after 91 days once the associated conversation is gone. Local deletion does not erase Google-held content or existing backups. [Google data terms](https://aistudio.google.com/docs/terms)
- An accepted turn reserves an atomic Student lease and saves the question plus pending assistant row. Failed turns retain their safe status and the original question, with no partial response. A repeated request ID returns the previous attempt. A changed payload with the same ID conflicts. Reopening the conversation or choosing **Check status** reconciles an interrupted browser request. An explicit new send after failure creates a new attempt. A timeout aborts the local wait and may still leave work in progress at Google.

## Effective default limits

| Limit | Default and configuration |
| --- | --- |
| Question | 4,000 Unicode characters via `INTELLILEARN_TUTOR_INPUT_CHARS`. Strict JSON up to 28 KiB for sends and 4 KiB for create and rename. |
| Input tokens | 6,000 including a framing allowance via `INTELLILEARN_TUTOR_INPUT_TOKENS`. The Gemini count endpoint checks history, instructions and schema. If the prompt is over budget, Node tries the current question without history once. |
| History | Up to ten eligible recent messages via `INTELLILEARN_TUTOR_HISTORY_MESSAGES`. Replays only complete user/assistant pairs. |
| Output | 2,048 tokens via `INTELLILEARN_TUTOR_OUTPUT_TOKENS`, one candidate, and at most 12,000 stored text characters. For the approved Flash-Lite model, request minimal thinking and reject a reply whose reported output plus thinking exceeds the configured limit. |
| Usage | Three attempts per rolling minute and 30 per rolling day via `INTELLILEARN_TUTOR_REQUESTS_PER_MINUTE` and `INTELLILEARN_TUTOR_REQUESTS_PER_DAY`. One active generation per Student across conversations. Application counters are independent of Google project quotas and count failures after admission. |
| Timeout | 45 seconds for token counting and generation via `INTELLILEARN_TUTOR_TIMEOUT_MS`. The database lease adds 15 seconds for finalization. SDK retries and continuations are disabled. |
| Storage | 30 active conversations per Student, 100 accepted turns per conversation, and up to 20 items per history or list page. |

The exact SDK pin is `@google/genai@3.7.0`, used with Node 24 and the Gemini Developer API. The model is configurable for an operator-approved change. If the configured model is unavailable, check project access first. Google lists `gemini-3.1-flash-lite` and `gemini-3.8-flash` as candidates with different pricing and lifecycle. Confirm capability, quota and authorization before changing the identifier. [SDK](https://github.com/googleapis/js-genai/releases/tag/v3.7.0) · [Model lifecycle](https://aistudio.google.com/docs/deprecations) · [Pricing](https://aistudio.google.com/docs/pricing)

## Routes

All Tutor conversation and context endpoints require a Tutor-approved active Student with a live password session. The Administrator can grant or revoke eligibility through `POST /api/auth/tutor-grant` and `POST /api/auth/tutor-revoke` with `{target,confirmed:true}`. Writes require the configured origin. Responses are private and unstored by caches.

| Route | Contract |
| --- | --- |
| `GET /api/ai-tutor/context` | `{data:{enabled,subjects}}`. Choices contain registration ID, subject, semester and guidance availability. |
| `GET /api/ai-tutor/conversations` | Optional `cursor`. Returns `{data:{items,nextCursor}}`. |
| `POST /api/ai-tutor/conversations` | `{requestId,title?}`. Returns the summary with `201` or `200` for an identical replay. |
| `GET /api/ai-tutor/conversations/{id}` | Optional `cursor`. Returns `{data:{conversation,messages,nextCursor}}`. |
| `PATCH /api/ai-tutor/conversations/{id}` | `{title}`. Returns the renamed summary. |
| `DELETE /api/ai-tutor/conversations/{id}` | Returns `204`. |
| `POST /api/ai-tutor/conversations/{id}/messages` | `{requestId,text,action,context}`. Actions are `ask`, `explain`, `notes` and `practice`. Context is `{mode:"general"}` or `{mode:"subject",registrationId,includeWeakArea}`. Returns `{data:{userMessage,assistantMessage,contextUsed}}` with `201` on completion, `200` on completed replay and `202` on pending replay. |

Failures use `{error:{code,message}}`. Ownership and missing IDs share `404`. Role, origin and pilot restrictions return `403`. Request conflicts, stale choices and active generations return `409`. Provider and application limit codes share `429` and identify the source. See the [proposal](AI_TUTOR_PROPOSAL.md) for design rationale and the [progress log](PROGRESS.md) for verification results.

## Verification and extension

~~~powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
.\tests\authentication\run.ps1 -Tutor -Production
.\tests\authentication\run.ps1 -TutorUpgrade
~~~

The Tutor test intercepts Google SDK requests in a test-only child process inside a disposable loopback Supabase project. These fixtures are for automated checks. The working-local smoke result below records live provider evidence separately. A broader evaluation could check each action type and a follow-up against known answers, measure latency and exercise conversation management with the approved pilot configuration.

### Working local smoke test

On 8 December 2026, the developer reported that AI Tutor initially showed **Tutor conversations could not be loaded**. After applying `20261207181309` via the reviewed local dry-run and migration workflow, the Tutor loaded and returned an academic reply.

A read-only check confirmed that the working local database records the migration and that four completed General-mode replies were saved between 14:13 and 14:22 IST. All four record `gemini-3.5-flash-lite` as both the requested model and Gemini's reported model version. The check confirmed one active, email-confirmed Administrator and one active, email-confirmed Student owner of the completed replies. It read model and status metadata only.

**Live provider connectivity verified for the approved non-personal adult examination pilot.** The developer verified the correct IntelliLearn-AI project in Google AI Studio on 8 December 2026. The selected time range was **1 Day**. The project was on the **Free tier** and the model was **Gemini 3.5 Flash Lite**.

| Provider metric | Observed usage | Project limit shown |
| --- | ---: | ---: |
| Peak requests per minute | 2 | 15 |
| Peak input tokens per minute | Approximately 2,940 | 250,000 |
| Daily requests | 4 | 500 |

The four provider requests are consistent with the four completed General-mode replies in the local database. The developer reviewed the visible explanation of overfitting and underfitting and found it relevant, understandable and consistent with basic machine learning concepts. This was a basic quality check of one visible reply. Full live coverage of all action types and follow-ups, comprehensive answer-quality evaluation across the saved replies, and sustained-load or latency measurement remain open. The approved pilot uses non-personal prompts in General mode. [Testing strategy](TESTING_STRATEGY.md#fr-07-ai-tutor-verification)

## Future extension

The stateless `generateTutorReply` service accepts an action, bounded same-conversation pairs and a minimal academic projection. FR-04 can reuse these boundaries for approved learning recommendations and practice. FR-17 would require a new Student-approved milestone or summary contract and its own consent and retention rules. Tutor transcripts stay within FR-07. FR-05's Python service is independent.

## FR-04 entry point

The Personalized Learning workspace links to the existing Tutor page without parameters. General mode applies, and users send only through the existing conversation interface. The approved free-demo context rules and Administrator-managed adult eligibility still apply. [Examination walkthrough](PERSONALIZED_LEARNING.md#examination-walkthrough)
