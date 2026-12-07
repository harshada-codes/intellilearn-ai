from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from math import isfinite
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, BeforeValidator, Field, StringConstraints, model_validator


TARGET = "final_subject_mark"
FEATURE_SCHEMA = 1
CONTRACT = 1
INSTITUTION_TIME = timezone(timedelta(hours=5, minutes=30))
Code = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")]
Digest = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


def decimal(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (float, int)):
        raise ValueError("A finite JSON number is required")
    try:
        converted = float(value)
    except OverflowError:
        raise ValueError("A finite JSON number is required") from None
    if not isfinite(converted):
        raise ValueError("A finite JSON number is required")
    return converted


def temporal(value: object) -> object:
    if not isinstance(value, (str, date)):
        raise ValueError("An ISO date or timestamp is required")
    return value


Number = Annotated[float, BeforeValidator(decimal)]
Score = Annotated[Number, Field(ge=0, le=100)]
Timestamp = Annotated[AwareDatetime, BeforeValidator(temporal)]
Day = Annotated[date, BeforeValidator(temporal)]
Sessions = Annotated[int, Field(strict=True, ge=0, le=1000)]


class ContractModel(BaseModel):
    model_config = {"extra": "forbid", "allow_inf_nan": False}


class FeaturePolicy(ContractModel):
    minimumScored: Annotated[int, Field(strict=True, ge=1, le=64)]
    useAttendance: Annotated[bool, Field(strict=True)]
    priorSgpaScale: Annotated[Number, Field(gt=0, le=10000)] | None


class Mark(ContractModel):
    slot: Code
    kind: Code
    observedOn: Day
    releasedAt: Timestamp | None
    observation: Literal["scored", "absent", "unavailable", "missing"]
    obtained: Annotated[Number, Field(ge=0)] | None
    maximum: Annotated[Number, Field(gt=0)]

    @model_validator(mode="after")
    def check_observation(self):
        if (self.observation == "scored") != (self.obtained is not None):
            raise ValueError("Only a scored observation has earned marks")
        if self.obtained is not None and self.obtained > self.maximum:
            raise ValueError("Earned marks exceed the maximum")
        if (self.observation == "missing") != (self.releasedAt is None):
            raise ValueError("An observation requires release evidence")
        check_release_day(self.observedOn, self.releasedAt)
        return self


def check_release_day(observed: date, released: datetime | None):
    if released is not None and observed > released.astimezone(INSTITUTION_TIME).date():
        raise ValueError("Release is earlier than the observation date")


class Attendance(ContractModel):
    observedOn: Day
    releasedAt: Timestamp
    attended: Sessions
    expected: Sessions

    @model_validator(mode="after")
    def check_attendance(self):
        if self.attended > self.expected:
            raise ValueError("Attended sessions exceed expected sessions")
        check_release_day(self.observedOn, self.releasedAt)
        return self


class PriorResult(ContractModel):
    issuedOn: Day
    releasedAt: Timestamp
    grade: Annotated[Number, Field(ge=0)]
    scale: Annotated[Number, Field(gt=0)]

    @model_validator(mode="after")
    def check_grade(self):
        if self.grade > self.scale:
            raise ValueError("Prior grade exceeds the verified scale")
        check_release_day(self.issuedOn, self.releasedAt)
        return self


class ObservationBundle(ContractModel):
    cutoff: Timestamp
    marks: Annotated[list[Mark], Field(max_length=64)]
    attendance: Annotated[list[Attendance], Field(max_length=256)]
    prior: PriorResult | None

    @model_validator(mode="after")
    def check_unique_observations(self):
        if len({mark.slot for mark in self.marks}) != len(self.marks):
            raise ValueError("Duplicate assessment slot")
        if len({record.observedOn for record in self.attendance}) != len(self.attendance):
            raise ValueError("Duplicate attendance day")
        return self


class Factors(ContractModel):
    scoredMarks: int
    absentMarks: int
    unavailableMarks: int
    missingMarks: int
    attendedSessions: int
    expectedSessions: int
    attendanceObservedDays: int
    attendanceNoSessionsDays: int
    priorResultUsed: bool


class IncompatibleFeatures(ValueError):
    pass


MARK_COLUMNS = ("mark_mean", "scored_marks", "absent_marks", "unavailable_marks", "missing_marks")
ATTENDANCE_COLUMNS = ("attendance_rate", "attended_sessions", "expected_sessions", "attendance_days", "no_sessions_days")


def columns(policy: FeaturePolicy) -> tuple[str, ...]:
    attendance = ATTENDANCE_COLUMNS if policy.useAttendance else ()
    prior = ("prior_grade",) if policy.priorSgpaScale is not None else ()
    return MARK_COLUMNS + attendance + prior


def eligible(day: date, released: datetime | None, cutoff: datetime) -> bool:
    return day <= cutoff.astimezone(INSTITUTION_TIME).date() and (released is None or released <= cutoff)


def normalize(obtained: float, maximum: float) -> float:
    return obtained / maximum * 100


def extract(bundle: ObservationBundle, policy: FeaturePolicy, slots: dict[str, str]):
    for mark in bundle.marks:
        if slots.get(mark.slot) != mark.kind:
            raise IncompatibleFeatures("Assessment slot or type is outside the approved regime")
    if bundle.attendance and not policy.useAttendance:
        raise IncompatibleFeatures("Attendance is outside the feature policy")
    if bundle.prior is not None and bundle.prior.scale != policy.priorSgpaScale:
        raise IncompatibleFeatures("Prior SGPA scale is outside the approved regime")

    marks = [mark for mark in bundle.marks if eligible(mark.observedOn, mark.releasedAt, bundle.cutoff)]
    scores = [normalize(mark.obtained, mark.maximum) for mark in marks if mark.obtained is not None]
    attendance = [row for row in bundle.attendance if eligible(row.observedOn, row.releasedAt, bundle.cutoff)]
    attended = sum(row.attended for row in attendance)
    expected = sum(row.expected for row in attendance)
    prior = bundle.prior
    prior_grade = normalize(prior.grade, prior.scale) if prior and eligible(prior.issuedOn, prior.releasedAt, bundle.cutoff) else None
    factors = Factors(
        scoredMarks=len(scores), absentMarks=sum(mark.observation == "absent" for mark in marks),
        unavailableMarks=sum(mark.observation == "unavailable" for mark in marks),
        missingMarks=sum(mark.observation == "missing" for mark in marks),
        attendedSessions=attended, expectedSessions=expected, attendanceObservedDays=len(attendance),
        attendanceNoSessionsDays=sum(row.expected == 0 for row in attendance), priorResultUsed=prior_grade is not None,
    )
    values = {
        "mark_mean": sum(scores) / len(scores) if scores else None,
        "scored_marks": len(scores), "absent_marks": factors.absentMarks,
        "unavailable_marks": factors.unavailableMarks, "missing_marks": factors.missingMarks,
        "attendance_rate": normalize(attended, expected) if expected else None,
        "attended_sessions": attended, "expected_sessions": expected, "attendance_days": factors.attendanceObservedDays,
        "no_sessions_days": factors.attendanceNoSessionsDays, "prior_grade": prior_grade,
    }
    return {name: values[name] for name in columns(policy)}, factors


def coverage_pattern(factors: Factors) -> str:
    attendance = "attendance" if factors.expectedSessions > 0 else "zero-sessions" if factors.attendanceObservedDays else "no-attendance"
    history = "prior" if factors.priorResultUsed else "no-prior"
    return f"{attendance}/{history}"
