# FR-05 performance prediction infrastructure

The approved target is the first officially issued final mark for one registered subject under a verified assessment regime, normalized to 0–100. The infrastructure can serve only a compatible, evaluated institutional model that has cleared a separate approval and Administrator activation. The institutional dataset, pilot subject, genuine model training and activation are pending. [Report requirements and feasibility review](PERFORMANCE_PREDICTION_PROPOSAL.md) · [Dataset acquisition specification](PERFORMANCE_PREDICTION_DATASET.md)

## Windows setup

Run from the repository root. The lock was resolved for Windows x64 and Python 3.11.9. FastAPI provides request validation with Pydantic, pandas and NumPy assemble features, scikit-learn fits pipelines, and Joblib persists verified artifacts. Uvicorn serves the app. Pytest and HTTPX are used for software verification.

```powershell
py -3.11 -m venv ml/.venv
.\ml\.venv\Scripts\python.exe -m pip install --only-binary=:all: -r ml/requirements-windows-py311.lock
.\ml\.venv\Scripts\python.exe -m pip check
.\ml\.venv\Scripts\python.exe -m pytest -q ml/tests
```

For the Next.js session, use the local Supabase settings described in the [README](../README.md#run-locally-on-windows). The FR-05 migration requires the pinned local CLI. Review the dry run before applying. The migration creates empty prediction tables and adds restricted RPCs.

```powershell
$env:DO_NOT_TRACK = '1'
npx.cmd --no-install supabase db push --dry-run --skip-vault
npx.cmd --no-install supabase db push --skip-vault
```

For local service verification, set the same randomly generated `INTELLILEARN_ML_TOKEN` in both the Next.js and Python process environments through a private process environment or ignored `.env.local` for Next.js. The Python process reads environment variables directly. Keep the token out of console output and command arguments. Start the Python service from the repository root.

```powershell
$env:INTELLILEARN_ML_PORT = '8765'
.\ml\.venv\Scripts\python.exe -m ml.intellilearn_ml.service
```

Set `INTELLILEARN_ML_URL` for Next.js to `http://127.0.0.1:8765` or the configured loopback port, then start Next.js as usual. Without a staged and activated operational model, the Student workflow can render availability and history with Python stopped. The service binds to `127.0.0.1` with a bounded request size and concurrency. `GET /health/live` checks the process. Authenticated `GET /health/ready` returns `503 model_unavailable` until an approved compatible artifact can load. Node sends a bounded forecast request without Student identifiers. It rejects redirects, invalid responses and timeouts. [Private API contracts](API_CONTRACTS.md#fr-05-prediction-contracts)

## Feature and model lifecycle

- A verified prediction window binds a division and subject to a regime, an observation cutoff and close instant, a source-backed map of assessment keys to canonical slots and types, and a feature coverage policy. Each mapping includes the exact FR-02 `sourceType` in addition to the canonical `slot` and `kind`. Set the window before the cutoff. The institution must verify that the close instant occurs by the earliest contributing final assessment or earlier official issue. The current schema supplies no first issue timestamp for a final subject total. Retire the window when the institution identifies an earlier close. A later verified window is a separate configuration record.
- The snapshot uses the institutional calendar (`Asia/Kolkata`) and requires each permitted mark or attendance record to have occurred and been released by the cutoff. It excludes drafts, voided rows and release timestamps after cutoff. A configured and observed assessment without an eligible observation has a separate missing state. Only scored values enter the normalized mark mean. Absence, unavailable marks and missing observations have separate counts. Attendance uses the sum of raw attended and expected sessions. A recorded zero denominator or absence of attendance records leaves the ratio missing. The optional prior feature is an already released prior completed enrollment's SGPA on the configured equivalent scale.
- A post-cutoff correction or void of a revision available at the cutoff makes the forecast snapshot stale. The Student projection withholds its numeric result and factors. History retains the original recorded estimate, source revision references, cutoff, model and the window. Source identifiers and raw academic data stay inside the authorized boundary. Next.js rechecks the session, registration, window, active model and source digest inside the save operation.
- `python -m ml.intellilearn_ml.training <approved.jsonl> <approved-config.json>` validates canonical data and its digest. The `--output <private-directory>` option fits and evaluates a new artifact offline. Use that option with genuine data only after separate dataset and training approval. The current pipeline compares linear and ridge regression using forward development folds, purges held-out Student keys and respects label availability. It reports held-out MAE, RMSE, prediction coverage, abstentions and missing labels. The baselines are cohort median, mean, persistence of in-term normalized marks and a grading-rule baseline when verified contributions are supplied.
- The trusted registry contains one private version directory per artifact with `manifest.json` and `pipeline.joblib`. `INTELLILEARN_ML_REGISTRY` identifies the directory. Set `INTELLILEARN_ML_TRUSTED_MANIFESTS` to a JSON object that maps approved artifact IDs to exact manifest SHA-256 digests. Files must come from trusted release storage. The service checks the manifest, package versions, ABI, artifact digest and feature columns before use. Joblib deserializes executable Python objects, so both the trusted manifest list and registry directory require controlled local access.
- An Administrator can stage a version by its trusted ID on **Prediction models**, configure a verified offering, retire a release or explicitly activate an eligible staged version. Activation also requires an exact immutable institutional manifest, explicit release gates with passing evaluation, and a compatible current window. `INTELLILEARN_ML_OPERATIONAL_VERSIONS` is a separate JSON list of cleared institutional artifact IDs. Leave it empty until separate operational approval. Research and software-test artifacts are ineligible even when trusted for local inspection. Activation and retirement events are audited. Rollback uses the same verification and activation process for a prior version.

## Teacher integration contract for Vivek

FR-05 affects shared navigation by adding **Performance prediction** to the Student workspace and **Prediction models** to the Administrator workspace. The Student overview links to the prediction view. Teacher navigation, existing FR-02 routes and Teacher analytics remain on their current contracts. The FR-05 migration adds a private schema and service-only RPCs, plus prediction lifecycle audit actions. Existing academic rows and roles follow the same policies. [API contracts](API_CONTRACTS.md#fr-05-prediction-contracts) · [Database schema](DATABASE_SCHEMA.md#fr-05-prediction-infrastructure)

| Field or state | Integration meaning |
| --- | --- |
| Scope and identifiers | One final subject mark for `enrollment_subjects.id` (the registration). It joins to `student_enrollments.id` and `subjects.id`. The enrollment joins to `student_profiles.id` and its owning `profiles.id`. The exact offering is division, subject and academic session. Equal display codes or names alone are insufficient identifiers. |
| Prediction provenance | A stored forecast includes its registration, model version, feature schema, verified window and regime, observation cutoff, generated time and protected source revision digest. A future Teacher projection should use approved summaries only. |
| `ready`, `model_unavailable`, `insufficient_data` | The snapshot is eligible for a request, a compatible validated model is unavailable, or released inputs fail required coverage. `modelAvailable` describes the compatible active registry entry separately from the data status. `ready` describes request eligibility. A missing forecast carries no score. |
| `window_not_open`, `window_closed`, `incompatible_inputs`, `snapshot_changed` | The verified window controls timing. Incompatible observations and a corrected or withdrawn snapshot prevent generation. A superseded history entry exposes timing and model version with its estimate withheld. Service failure is a retryable `503`. |
| Authorization | The current API grants Student own-subject access and Administrator model operations only. The existing Teacher roster and academic records continue using active assignments. Any future forecast access requires explicit approval for the exact active Teacher, session, division, subject and current Student registration, with independent live account and session checks in the application and database. |

Teacher code should consume only an approved read projection if that access is added. The Student API, private RPCs, source revision records and model service are unavailable to Teacher clients. There is no bulk Teacher prediction endpoint.
