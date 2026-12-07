from __future__ import annotations

import json
import os
from pathlib import Path
from secrets import compare_digest
from typing import Annotated, Literal

import numpy as np
import pandas as pd
import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import Field, TypeAdapter, ValidationError

from .artifacts import ArtifactUnavailable, Registry, Scope
from .features import Code, ContractModel, Digest, Factors, IncompatibleFeatures, ObservationBundle, Score, coverage_pattern, extract


class PredictionRequest(ContractModel):
    contractVersion: Literal[1]
    featureSchema: Literal[1]
    target: Literal["final_subject_mark"]
    modelVersion: Code
    manifestSha256: Digest
    scope: Scope
    observations: ObservationBundle


class Available(ContractModel):
    status: Literal["available"] = "available"
    modelVersion: Code
    featureSchema: Literal[1] = 1
    estimate: Score
    factors: Factors


class Unavailable(ContractModel):
    status: Literal["insufficient_data", "incompatible_inputs"]


def configured_registry():
    root = os.getenv("INTELLILEARN_ML_REGISTRY")
    trusted = TypeAdapter(dict[Code, Digest]).validate_json(os.getenv("INTELLILEARN_ML_TRUSTED_MANIFESTS", "{}"))
    approved = TypeAdapter(list[Code]).validate_json(os.getenv("INTELLILEARN_ML_OPERATIONAL_VERSIONS", "[]"))
    return Registry(Path(root) if root else None, trusted, set(approved))


def infer(registry: Registry, payload: PredictionRequest):
    manifest, digest, artifact = registry.read(payload.modelVersion)
    if not registry.eligible(manifest):
        raise ArtifactUnavailable("No approved operational model")
    if digest != payload.manifestSha256 or manifest.featureSchema != payload.featureSchema or manifest.target != payload.target or manifest.scope != payload.scope:
        return Unavailable(status="incompatible_inputs")
    try:
        values, factors = extract(payload.observations, manifest.policy, manifest.slots)
    except IncompatibleFeatures:
        return Unavailable(status="incompatible_inputs")
    if factors.scoredMarks < manifest.policy.minimumScored or coverage_pattern(factors) not in manifest.coveragePatterns:
        return Unavailable(status="insufficient_data")
    model = registry.load(manifest, artifact)
    estimate = model.predict(pd.DataFrame([values], dtype=float))
    if estimate.shape != (1,) or not np.isfinite(estimate).all():
        raise ArtifactUnavailable("The pipeline returned an invalid result")
    return Available(modelVersion=manifest.version, estimate=float(np.clip(estimate[0], 0, 100)), factors=factors)


def create_app(registry: Registry, token: str | None) -> FastAPI:
    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)

    def authorize(authorization: Annotated[str | None, Header()] = None):
        if not token or len(token) < 32 or not token.isascii() or not authorization or not compare_digest(
            authorization.encode(), f"Bearer {token}".encode(),
        ):
            raise HTTPException(401, "service_unauthenticated")

    @app.get("/health/live")
    def live():
        return {"status": "live"}

    @app.get("/health/ready", dependencies=[Depends(authorize)])
    def ready():
        for release in sorted(registry.approved.intersection(registry.trusted)):
            try:
                if registry.metadata(release)["operationalEligible"]:
                    return {"status": "ready"}
            except ArtifactUnavailable:
                continue
        raise HTTPException(503, "model_unavailable")

    @app.get("/v1/models/{release}", dependencies=[Depends(authorize)])
    def model_metadata(release: str):
        # Registry access is by its configured allowlist of validated version codes.
        try:
            return registry.metadata(release)
        except ArtifactUnavailable:
            raise HTTPException(503, "model_unavailable") from None

    @app.post("/v1/predict", response_model=Available | Unavailable, dependencies=[Depends(authorize)])
    async def predict(request: Request):
        limit = 128 * 1024
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > limit:
                raise HTTPException(413, "payload_too_large")
            body.extend(chunk)
        try:
            payload = PredictionRequest.model_validate_json(body)
        except ValidationError:
            raise HTTPException(422, "invalid_prediction_request") from None
        try:
            return await run_in_threadpool(infer, registry, payload)
        except ArtifactUnavailable:
            raise HTTPException(503, "model_unavailable") from None

    return app


def main():
    try:
        registry = configured_registry()
        port = int(os.getenv("INTELLILEARN_ML_PORT", "8765"))
        if not 1024 <= port <= 65535:
            raise ValueError("Invalid port")
        token = os.getenv("INTELLILEARN_ML_TOKEN")
        if not token or len(token) < 32 or not token.isascii():
            raise ValueError("A dedicated service token is required")
    except (ValueError, json.JSONDecodeError):
        raise SystemExit("Invalid local ML service configuration") from None
    uvicorn.run(create_app(registry, token), host="127.0.0.1", port=port, access_log=False,
                proxy_headers=False, limit_concurrency=24, timeout_keep_alive=5)


if __name__ == "__main__":
    main()
