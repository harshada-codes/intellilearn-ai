from __future__ import annotations

import argparse
import io
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

import joblib
import numpy as np
import pandas as pd
from pydantic import Field, model_validator
from sklearn.dummy import DummyRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .artifacts import DatasetProvenance, Manifest, Metrics, ReleaseGates, Scope, dependency_versions, lock_json, sha256
from .features import (
    FEATURE_SCHEMA, TARGET, Code, ContractModel, FeaturePolicy, Number, ObservationBundle, Timestamp,
    coverage_pattern, eligible, extract, normalize,
)


class FinalMark(ContractModel):
    obtained: Annotated[Number, Field(ge=0)]
    maximum: Annotated[Number, Field(gt=0)]
    publishedAt: Timestamp

    @model_validator(mode="after")
    def check_maximum(self):
        if self.obtained > self.maximum:
            raise ValueError("The final mark exceeds the maximum")
        return self


class DatasetRow(ContractModel):
    student: Code
    enrollment: Code
    cohort: Code
    scope: Scope
    observations: ObservationBundle
    finalMark: FinalMark | None

    @model_validator(mode="after")
    def check_outcome(self):
        if self.finalMark is not None and self.finalMark.publishedAt <= self.observations.cutoff:
            raise ValueError("The final mark must be published after cutoff")
        return self


class TrainingConfig(ContractModel):
    modelVersion: Code
    codeRevision: Code
    dataset: DatasetProvenance
    scope: Scope
    policy: FeaturePolicy
    slots: Annotated[dict[Code, Code], Field(min_length=1, max_length=64)]
    weights: dict[Code, Annotated[Number, Field(gt=0, lt=1)]] = Field(default_factory=dict)
    testCohorts: Annotated[int, Field(strict=True, ge=1)] = 1
    gates: ReleaseGates | None = None

    @model_validator(mode="after")
    def check_weights(self):
        if not self.weights.keys() <= self.slots.keys() or sum(self.weights.values()) >= 1:
            raise ValueError("Verified weights must represent a partial contribution to the final mark")
        if self.policy.minimumScored > len(self.slots):
            raise ValueError("The policy requires more marks than the configured assessment slots")
        return self


@dataclass(frozen=True)
class Example:
    row: DatasetRow
    features: dict[str, float | None]
    eligible: bool
    pattern: str
    target: float | None
    known_points: float
    known_weight: float


def load_dataset(path: Path, config: TrainingConfig) -> list[Example]:
    raw = path.read_bytes()
    if sha256(raw) != config.dataset.sha256:
        raise ValueError("Dataset digest differs from the approved manifest")
    examples = []
    seen = set()
    for line_number, line in enumerate(raw.splitlines(), start=1):
        try:
            row = DatasetRow.model_validate_json(line)
            key = (row.student, row.cohort)
            if row.scope != config.scope or key in seen:
                raise ValueError("Incompatible scope or duplicate Student/cohort")
            seen.add(key)
            features, factors = extract(row.observations, config.policy, config.slots)
            known_points = 0.0
            known_weight = 0.0
            for mark in row.observations.marks:
                if mark.slot in config.weights and mark.obtained is not None and eligible(mark.observedOn, mark.releasedAt, row.observations.cutoff):
                    width = config.weights[mark.slot]
                    known_weight += width
                    known_points += width * normalize(mark.obtained, mark.maximum)
            final = row.finalMark
            target = normalize(final.obtained, final.maximum) if final else None
            examples.append(Example(row, features, factors.scoredMarks >= config.policy.minimumScored,
                                    coverage_pattern(factors), target, known_points, known_weight))
        except ValueError as error:
            raise ValueError(f"Invalid dataset row {line_number}") from error
    if not examples:
        raise ValueError("The dataset is empty")
    return sorted(examples, key=lambda item: (item.row.observations.cutoff, item.row.cohort, item.row.student))


def cohorts_of(examples: list[Example]) -> list[list[Example]]:
    cohorts = {}
    for example in examples:
        cohorts.setdefault(example.row.cohort, []).append(example)
    groups = list(cohorts.values())
    for left, right in zip(groups, groups[1:]):
        if left[-1].row.observations.cutoff >= right[0].row.observations.cutoff:
            raise ValueError("Chronological cohort cutoff ranges must not overlap")
    return groups


def fit_rows(earlier: list[Example], held_out: list[Example]) -> list[Example]:
    excluded = {example.row.student for example in held_out}
    training_date = held_out[0].row.observations.cutoff
    selected = [example for example in earlier if example.eligible and example.row.finalMark
                and example.row.student not in excluded and example.row.finalMark.publishedAt < training_date]
    if len({example.row.student for example in selected}) < 2:
        raise ValueError("Too few eligible distinct training Students before the held-out cutoff")
    return selected


def frame(examples: list[Example]) -> pd.DataFrame:
    return pd.DataFrame([example.features for example in examples], dtype=float)


def pipeline(algorithm: Literal["linear", "ridge"]) -> Pipeline:
    estimator = LinearRegression() if algorithm == "linear" else Ridge(alpha=1.0)
    return Pipeline([
        ("impute", SimpleImputer(strategy="median", add_indicator=True, keep_empty_features=True)),
        ("scale", StandardScaler()),
        ("regress", estimator),
    ])


def scores_for(train: list[Example], holdout: list[Example]):
    patterns = {row.pattern for row in train}
    accepted = [item for item in holdout if item.eligible and item.pattern in patterns]
    scored = [item for item in accepted if item.target is not None]
    if not scored:
        raise ValueError("No eligible labeled observations in a held-out cohort")
    return accepted, scored


def measure(holdout: list[Example], accepted: list[Example], scored: list[Example], predicted) -> Metrics:
    expected = [item.target for item in scored]
    predicted = np.asarray(predicted)
    if predicted.shape != (len(scored),) or not np.isfinite(predicted).all():
        raise ValueError("The model returned an invalid prediction vector")
    predicted = np.clip(predicted, 0, 100)
    return Metrics(mae=float(mean_absolute_error(expected, predicted)),
                   rmse=float(root_mean_squared_error(expected, predicted)),
                   coverage=len(accepted) / len(holdout), predictions=len(scored),
                   evaluatedStudents=len({item.row.student for item in scored}),
                   abstained=len(holdout) - len(accepted), missingLabels=sum(item.target is None for item in holdout))


def baselines(train, holdout, accepted, scored, *, weighted):
    train_marks = [item.target for item in train]
    sample = np.zeros((len(scored), 1))
    results = {}
    for name in ("median", "mean"):
        model = DummyRegressor(strategy=name).fit(np.zeros((len(train), 1)), train_marks)
        results[name] = measure(holdout, accepted, scored, model.predict(sample))
    results["persistence"] = measure(holdout, accepted, scored, [item.features["mark_mean"] for item in scored])
    if weighted:
        remaining = np.median([np.clip((item.target - item.known_points) / (1 - item.known_weight), 0, 100) for item in train])
        estimated = [item.known_points + (1 - item.known_weight) * remaining for item in scored]
        results["grading_rule"] = measure(holdout, accepted, scored, estimated)
    return results


def train_model(examples: list[Example], config: TrainingConfig):
    groups = cohorts_of(examples)
    if len(groups) < config.testCohorts + 2:
        raise ValueError("Separate chronological training, development and final cohorts are required")
    final = [item for group in groups[-config.testCohorts:] for item in group]
    final_students = {item.row.student for item in final}
    development = [[item for item in group if item.row.student not in final_students] for group in groups[:-config.testCohorts]]
    if any(not group for group in development):
        raise ValueError("A development cohort is empty after purging test Students")
    losses = {"linear": [], "ridge": []}
    partitions = []
    for index in range(1, len(development)):
        validation = development[index]
        fit = fit_rows([item for group in development[:index] for item in group], validation)
        accepted, scored = scores_for(fit, validation)
        for algorithm in losses:
            candidate = pipeline(algorithm).fit(frame(fit), [item.target for item in fit])
            losses[algorithm].append(measure(validation, accepted, scored, candidate.predict(frame(scored))).mae)
        partitions.append((fit, validation))
    algorithm = min(losses, key=lambda name: (float(np.mean(losses[name])), name))
    fit = fit_rows([item for group in development for item in group], final)
    accepted, scored = scores_for(fit, final)
    fitted = pipeline(algorithm).fit(frame(fit), [item.target for item in fit])
    performance = measure(final, accepted, scored, fitted.predict(frame(scored)))
    reference = baselines(fit, final, accepted, scored, weighted=bool(config.weights))
    partitions.append((fit, final))
    split = [[[(row.row.student, row.row.cohort, row.row.enrollment) for row in group] for group in pair] for pair in partitions]
    return fitted, {
        "algorithm": algorithm, "coveragePatterns": sorted({item.pattern for item in fit}),
        "trainCohorts": sorted({item.row.cohort for item in fit}), "testCohorts": sorted({item.row.cohort for item in final}),
        "splitSha256": sha256(lock_json(split)), "evaluation": performance, "baselines": reference,
    }


def write_artifact(dataset: Path, config: TrainingConfig, output: Path) -> str:
    fitted, report = train_model(load_dataset(dataset, config), config)
    model = io.BytesIO()
    joblib.dump(fitted, model, compress=3)
    artifact = model.getvalue()
    manifest = Manifest(
        version=config.modelVersion, scope=config.scope, target=TARGET, featureSchema=FEATURE_SCHEMA,
        policy=config.policy, slots=config.slots, gates=config.gates, codeRevision=config.codeRevision,
        trainedAt=datetime.now(timezone.utc), dataset=config.dataset, packages=dependency_versions(),
        pythonAbi="3.11", artifactSha256=sha256(artifact), **report,
    )
    destination = output / config.modelVersion
    destination.mkdir(parents=True, exist_ok=False)
    (destination / "pipeline.joblib").write_bytes(artifact)
    raw = lock_json(manifest.model_dump(mode="json"))
    (destination / "manifest.json").write_bytes(raw)
    return sha256(raw)


def main():
    parser = argparse.ArgumentParser(description="Validate canonical FR-05 data or evaluate and stage an offline model")
    parser.add_argument("dataset", type=Path)
    parser.add_argument("config", type=Path)
    parser.add_argument("--output", type=Path, help="Create a new release in this private directory. Omit to validate only.")
    args = parser.parse_args()
    try:
        config = TrainingConfig.model_validate_json(args.config.read_bytes())
        if args.output is None:
            examples = load_dataset(args.dataset, config)
            print(f"Validated {len(examples)} rows in {len(cohorts_of(examples))} chronological cohorts ({config.dataset.kind}).")
        else:
            print(f"Staged {config.modelVersion} ({config.dataset.kind}). Manifest SHA-256 {write_artifact(args.dataset, config, args.output)}")
    except (ValueError, OSError) as error:
        # Validation errors may contain source data. Only the fixed top-level result is emitted.
        parser.exit(1, f"Dataset validation or evaluation failed ({type(error).__name__}).\n")


if __name__ == "__main__":
    main()
