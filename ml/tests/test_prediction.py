import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from ml.intellilearn_ml.artifacts import ArtifactUnavailable, Registry, lock_json, sha256
from ml.intellilearn_ml.features import FeaturePolicy, IncompatibleFeatures, ObservationBundle, coverage_pattern, extract
from ml.intellilearn_ml.service import PredictionRequest, create_app, infer
from ml.intellilearn_ml.training import TrainingConfig, cohorts_of, fit_rows, load_dataset, train_model, write_artifact


def bundle():
    return {
        "cutoff": "2025-02-15T12:00:00+05:30",
        "marks": [
            {"slot": "internal", "kind": "test", "observedOn": "2025-02-10", "releasedAt": "2025-02-15T06:30:00Z",
             "observation": "scored", "obtained": 36, "maximum": 50},
            {"slot": "quiz", "kind": "quiz", "observedOn": "2025-02-12", "releasedAt": "2025-02-15T06:30:00.001Z",
             "observation": "scored", "obtained": 20, "maximum": 20},
            {"slot": "zero", "kind": "quiz", "observedOn": "2025-02-12", "releasedAt": "2025-02-14T12:00:00Z",
             "observation": "scored", "obtained": 0, "maximum": 10},
            {"slot": "absent", "kind": "quiz", "observedOn": "2025-02-12", "releasedAt": "2025-02-14T12:00:00Z",
             "observation": "absent", "obtained": None, "maximum": 10},
            {"slot": "unavailable", "kind": "quiz", "observedOn": "2025-02-12", "releasedAt": "2025-02-14T12:00:00Z",
             "observation": "unavailable", "obtained": None, "maximum": 10},
            {"slot": "missing", "kind": "quiz", "observedOn": "2025-02-12", "releasedAt": None,
             "observation": "missing", "obtained": None, "maximum": 10},
        ],
        "attendance": [
            {"observedOn": "2025-02-12", "releasedAt": "2025-02-14T12:00:00Z", "attended": 0, "expected": 2},
            {"observedOn": "2025-02-13", "releasedAt": "2025-02-14T12:00:00Z", "attended": 3, "expected": 3},
            {"observedOn": "2025-02-14", "releasedAt": "2025-02-14T12:00:00Z", "attended": 0, "expected": 0},
            {"observedOn": "2025-02-15", "releasedAt": "2025-02-15T07:00:00Z", "attended": 5, "expected": 5},
        ],
        "prior": {"issuedOn": "2025-01-01", "releasedAt": "2025-02-01T06:30:00Z", "grade": 0, "scale": 10},
    }


def test_shared_normalization_and_availability():
    observations = ObservationBundle.model_validate(bundle())
    policy = FeaturePolicy(minimumScored=1, useAttendance=True, priorSgpaScale=10)
    slots = {mark.slot: mark.kind for mark in observations.marks}
    values, factors = extract(observations, policy, slots)
    assert values["mark_mean"] == 36  # 72 and zero, with equal weight by sitting.
    assert values["attendance_rate"] == 60
    assert values["prior_grade"] == 0
    assert (factors.scoredMarks, factors.absentMarks, factors.unavailableMarks, factors.missingMarks) == (2, 1, 1, 1)
    assert (factors.attendedSessions, factors.expectedSessions) == (3, 5)
    assert (factors.attendanceObservedDays, factors.attendanceNoSessionsDays) == (3, 1)
    assert factors.priorResultUsed
    with pytest.raises(IncompatibleFeatures):
        extract(observations, policy, {})


def test_zero_expected_attendance_and_late_publication_are_distinct():
    raw = bundle()
    raw["attendance"] = raw["attendance"][2:]
    raw["prior"]["releasedAt"] = "2025-02-16T00:00:00Z"
    observations = ObservationBundle.model_validate(raw)
    values, factors = extract(observations, FeaturePolicy(minimumScored=1, useAttendance=True, priorSgpaScale=10),
                              {mark.slot: mark.kind for mark in observations.marks})
    assert values["attendance_rate"] is None
    assert values["prior_grade"] is None
    assert factors.expectedSessions == 0
    assert factors.attendanceObservedDays == 1
    assert coverage_pattern(factors) == "zero-sessions/no-prior"


@pytest.mark.parametrize("bad", ["duplicate", "negative_mark", "bad_maximum", "over_attended", "missing_release", "no_timezone"])
def test_input_validation(bad):
    raw = bundle()
    match bad:
        case "duplicate": raw["marks"].append(raw["marks"][0])
        case "negative_mark": raw["marks"][0]["obtained"] = -1
        case "bad_maximum": raw["marks"][0]["maximum"] = 0
        case "over_attended": raw["attendance"][0]["attended"] = 3
        case "missing_release": raw["marks"][0]["releasedAt"] = None
        case "no_timezone": raw["cutoff"] = "2025-02-15T12:00:00"
    with pytest.raises(ValidationError):
        ObservationBundle.model_validate(raw)


@pytest.fixture
def isolated_path():
    with TemporaryDirectory(prefix="intellilearn-fr05-test-") as directory:
        yield Path(directory)


@pytest.fixture
def sandbox_data(isolated_path):
    scope = {"branch": "FIX", "semester": 1, "subject": "FIX-TEST", "regime": "test-regime"}
    rows = []
    for cohort in range(4):
        cutoff = datetime(2020 + cohort, 2, 12, 12, tzinfo=timezone.utc)
        for index, student in enumerate(["repeat", *(f"test-{cohort}-{i}" for i in range(5))]):
            score = index * 6
            published = cutoff + timedelta(days=60)
            rows.append({"student": student, "enrollment": f"{cohort}-{index}", "cohort": f"test-{cohort}", "scope": scope,
                         "observations": {"cutoff": cutoff.isoformat(), "prior": None, "attendance": [], "marks": [
                             {"slot": "internal", "kind": "test", "observedOn": cutoff.date().isoformat(),
                              "releasedAt": cutoff.isoformat(), "observation": "scored", "obtained": score, "maximum": 40},
                         ]}, "finalMark": {"obtained": score + 10, "maximum": 50, "publishedAt": published.isoformat()}})
    rows[-1]["finalMark"] = None
    rows[-2]["observations"]["marks"][0]["releasedAt"] = published.isoformat()
    path = isolated_path / "software-test.jsonl"
    raw = b"".join(lock_json(row).replace(b"\n", b"") + b"\n" for row in rows)
    path.write_bytes(raw)
    config = TrainingConfig.model_validate({
        "modelVersion": "test-fixture", "codeRevision": "software-test",
        "dataset": {"kind": "software_test", "source": "Isolated Python fixture", "version": "test",
                    "permissionsReference": "Test only", "sha256": sha256(raw)},
        "scope": scope, "policy": {"minimumScored": 1, "useAttendance": False, "priorSgpaScale": None},
        "slots": {"internal": "test"}, "weights": {"internal": 0.3},
    })
    return path, config, rows


def test_training_keeps_students_and_future_labels_out_of_fit(sandbox_data):
    path, config, rows = sandbox_data
    examples = load_dataset(path, config)
    groups = cohorts_of(examples)
    assert "repeat" not in {item.row.student for item in fit_rows(groups[0], groups[1])}
    newest = groups[-1]
    assert all(item.row.finalMark.publishedAt < newest[0].row.observations.cutoff
               for item in fit_rows([item for group in groups[:-1] for item in group], newest))
    model, report = train_model(examples, config)
    _, repeated = train_model(examples, config)
    assert model.feature_names_in_[0] == "mark_mean"
    assert report == repeated
    assert report["evaluation"].abstained == 1
    assert report["evaluation"].missingLabels == 1
    assert report["evaluation"].coverage == 5 / 6
    assert report["evaluation"].predictions == 4
    assert set(report["baselines"]) == {"mean", "median", "persistence", "grading_rule"}
    assert report["testCohorts"] == [rows[-1]["cohort"]]


def test_reject_duplicate_and_wrong_dataset_hash(sandbox_data):
    path, config, _ = sandbox_data
    path.write_bytes(path.read_bytes() * 2)
    with pytest.raises(ValueError, match="digest"):
        load_dataset(path, config)
    revised = config.model_copy(update={"dataset": config.dataset.model_copy(update={"sha256": sha256(path.read_bytes())})})
    with pytest.raises(ValueError, match="Invalid dataset row"):
        load_dataset(path, revised)


def test_verified_artifact_and_private_api_keep_software_fixture_ineligible(isolated_path, sandbox_data):
    path, config, rows = sandbox_data
    registry_path = isolated_path / "test-registry"
    digest = write_artifact(path, config, registry_path)
    registry = Registry(registry_path, {config.modelVersion: digest}, {config.modelVersion})
    manifest, observed_digest, artifact = registry.read(config.modelVersion)
    assert observed_digest == digest and registry.load(manifest, artifact)
    assert not registry.eligible(manifest)
    token = "isolated-test-token-for-application-tests"
    headers = {"Authorization": f"Bearer {token}"}
    request = {"contractVersion": 1, "featureSchema": 1, "target": "final_subject_mark", "modelVersion": config.modelVersion,
               "manifestSha256": digest, "scope": config.scope.model_dump(), "observations": rows[0]["observations"]}

    async def verify_api():
        transport = ASGITransport(app=create_app(registry, token))
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            assert (await client.get("/health/live")).json() == {"status": "live"}
            assert (await client.get("/health/ready")).status_code == 401
            assert (await client.get("/health/ready", headers=headers)).status_code == 503
            metadata = await client.get(f"/v1/models/{config.modelVersion}", headers=headers)
            assert metadata.json()["operationalEligible"] is False
            assert (await client.post("/v1/predict", json=request)).status_code == 401
            assert (await client.post("/v1/predict", json={**request, "studentId": "disallowed"}, headers=headers)).status_code == 422
            assert (await client.post("/v1/predict", json=request, headers=headers)).status_code == 503
            assert (await client.post("/v1/predict", content=b" " * (128 * 1024 + 1), headers=headers)).status_code == 413

    asyncio.run(verify_api())
    (registry_path / config.modelVersion / "pipeline.joblib").write_bytes(b"tampered")
    with pytest.raises(ArtifactUnavailable, match="verification"):
        registry.read(config.modelVersion)


def test_isolated_inference_engine_rejects_scope_and_abstains_on_missing_marks(isolated_path, sandbox_data, monkeypatch):
    path, config, rows = sandbox_data
    registry_path = isolated_path / "test-registry"
    digest = write_artifact(path, config, registry_path)
    registry = Registry(registry_path, {config.modelVersion: digest}, set())
    request = PredictionRequest.model_validate({
        "contractVersion": 1, "featureSchema": 1, "target": "final_subject_mark", "modelVersion": config.modelVersion,
        "manifestSha256": digest, "scope": config.scope.model_dump(), "observations": rows[0]["observations"],
    })
    # Isolate the inference function from the operational release gate. Other tests verify the gate.
    monkeypatch.setattr(registry, "eligible", lambda _manifest: True)
    assert infer(registry, request.model_copy(update={"manifestSha256": "0" * 64})).status == "incompatible_inputs"
    incompatible = request.scope.model_copy(update={"regime": "different"})
    assert infer(registry, request.model_copy(update={"scope": incompatible})).status == "incompatible_inputs"
    incomplete = request.observations.model_copy(update={"marks": []})
    assert infer(registry, request.model_copy(update={"observations": incomplete})).status == "insufficient_data"
    result = infer(registry, request)
    assert result.status == "available" and 0 <= result.estimate <= 100
    assert result.factors.scoredMarks == 1
