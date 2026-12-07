from __future__ import annotations

import hashlib
import io
import json
import sys
from importlib.metadata import version
from pathlib import Path
from typing import Annotated, Literal

import joblib
from pydantic import Field, ValidationError
from sklearn.pipeline import Pipeline

from .features import Code, ContractModel, Digest, FeaturePolicy, Number, Score, Timestamp, columns


PACKAGES = ("joblib", "numpy", "pandas", "scikit-learn", "scipy", "threadpoolctl")


class Scope(ContractModel):
    branch: Code
    semester: Annotated[int, Field(strict=True, ge=1, le=8)]
    subject: Annotated[str, Field(min_length=1, max_length=200)]
    regime: Code


class DatasetProvenance(ContractModel):
    kind: Literal["institutional", "public_research", "software_test"]
    source: Annotated[str, Field(min_length=1, max_length=240)]
    version: Code
    permissionsReference: Annotated[str, Field(min_length=1, max_length=240)]
    sha256: Digest


class Metrics(ContractModel):
    mae: Score
    rmse: Score
    coverage: Annotated[Number, Field(ge=0, le=1)]
    predictions: Annotated[int, Field(strict=True, ge=1)]
    evaluatedStudents: Annotated[int, Field(strict=True, ge=1)]
    abstained: Annotated[int, Field(strict=True, ge=0)]
    missingLabels: Annotated[int, Field(strict=True, ge=0)]


class ReleaseGates(ContractModel):
    maxMae: Score
    maxRmse: Score
    minCoverage: Annotated[Number, Field(gt=0, le=1)]
    minImprovement: Annotated[Number, Field(gt=0, le=100)]
    minTestStudents: Annotated[int, Field(strict=True, ge=2)]
    minTestCohorts: Annotated[int, Field(strict=True, ge=1)]


class Manifest(ContractModel):
    version: Code
    target: Literal["final_subject_mark"]
    featureSchema: Literal[1]
    scope: Scope
    policy: FeaturePolicy
    slots: Annotated[dict[Code, Code], Field(min_length=1, max_length=64)]
    coveragePatterns: Annotated[list[Literal[
        "attendance/prior", "attendance/no-prior", "zero-sessions/prior", "zero-sessions/no-prior", "no-attendance/prior", "no-attendance/no-prior",
    ]], Field(min_length=1, max_length=6)]
    algorithm: Literal["linear", "ridge"]
    codeRevision: Code
    trainedAt: Timestamp
    dataset: DatasetProvenance
    trainCohorts: Annotated[list[Code], Field(min_length=2)]
    testCohorts: Annotated[list[Code], Field(min_length=1)]
    splitSha256: Digest
    evaluation: Metrics
    baselines: Annotated[dict[Literal["median", "mean", "persistence", "grading_rule"], Metrics], Field(min_length=3, max_length=4)]
    gates: ReleaseGates | None
    packages: dict[str, str]
    pythonAbi: Literal["3.11"]
    artifactSha256: Digest

    def meets_gates(self):
        gates = self.gates
        score = self.evaluation
        baseline = min(metric.mae for metric in self.baselines.values())
        return (
            self.dataset.kind == "institutional" and gates is not None
            and {"median", "mean", "persistence"} <= self.baselines.keys()
            and len(set(self.testCohorts)) >= gates.minTestCohorts
            and len(set(self.trainCohorts)) >= 2
            and not set(self.trainCohorts).intersection(self.testCohorts)
            and score.evaluatedStudents >= gates.minTestStudents
            and score.mae <= gates.maxMae and score.rmse <= gates.maxRmse
            and score.coverage >= gates.minCoverage and baseline - score.mae >= gates.minImprovement
        )


def dependency_versions():
    return {name: version(name) for name in PACKAGES}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class ArtifactUnavailable(Exception):
    pass


class Registry:
    def __init__(self, root: Path | None, trusted: dict[str, str], approved: set[str]):
        self.root = root.resolve() if root else None
        self.trusted = trusted
        self.approved = approved

    def read(self, release: str) -> tuple[Manifest, str, bytes]:
        digest = self.trusted.get(release)
        if not self.root or not digest:
            raise ArtifactUnavailable("Unknown artifact version")
        folder = self.root / release
        try:
            if folder.resolve().parent != self.root:
                raise ArtifactUnavailable("Artifact directory is outside the registry")
            manifest_path = folder / "manifest.json"
            model_path = folder / "pipeline.joblib"
            if any(path.resolve().parent != folder.resolve() for path in (manifest_path, model_path)):
                raise ArtifactUnavailable("Artifact files are outside the registry")
            with manifest_path.open("rb") as source:
                raw_manifest = source.read(256 * 1024 + 1)
            if len(raw_manifest) > 256 * 1024 or sha256(raw_manifest) != digest:
                raise ArtifactUnavailable("Manifest verification failed")
            manifest = Manifest.model_validate_json(raw_manifest)
            if manifest.version != release or sys.version_info[:2] != (3, 11) or manifest.packages != dependency_versions():
                raise ArtifactUnavailable("Incompatible artifact environment")
            with model_path.open("rb") as source:
                artifact = source.read(32 * 1024 * 1024 + 1)
            if len(artifact) > 32 * 1024 * 1024 or sha256(artifact) != manifest.artifactSha256:
                raise ArtifactUnavailable("Artifact verification failed")
        except (OSError, ValidationError, ValueError) as error:
            raise ArtifactUnavailable("Artifact could not be verified") from error
        return manifest, digest, artifact

    def eligible(self, manifest: Manifest) -> bool:
        return manifest.version in self.approved and manifest.meets_gates()

    def load(self, manifest: Manifest, verified_artifact: bytes) -> Pipeline:
        # The same already-hashed bytes are deserialized, even if the file changes concurrently.
        try:
            pipeline = joblib.load(io.BytesIO(verified_artifact))
            if not isinstance(pipeline, Pipeline) or tuple(pipeline.feature_names_in_) != columns(manifest.policy):
                raise ValueError("Feature columns do not match the manifest")
            return pipeline
        except Exception as error:
            raise ArtifactUnavailable("Trusted pipeline could not be loaded") from error

    def metadata(self, release: str):
        manifest, digest, artifact = self.read(release)
        self.load(manifest, artifact)
        return {"manifest": manifest, "manifestSha256": digest, "operationalEligible": self.eligible(manifest)}


def lock_json(data: object) -> bytes:
    return (json.dumps(data, indent=2, sort_keys=True, allow_nan=False) + "\n").encode("utf-8")
