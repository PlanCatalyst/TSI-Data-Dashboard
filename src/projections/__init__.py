"""Forecast contract helpers: series quality gates and projections.json validation
(docs/data-contract.md section 8). The forecast stage lives in ``src.forecasting``."""

from src.projections.quality_gates import (
    GATE_REASONS,
    UX_UNAVAILABLE_COPY,
    GateResult,
    assess_series,
)
from src.projections.validate import (
    RECORD_STATUSES,
    ProjectionValidationError,
    validate_projections,
    validate_record,
)

__all__ = [
    "GATE_REASONS",
    "UX_UNAVAILABLE_COPY",
    "GateResult",
    "assess_series",
    "RECORD_STATUSES",
    "ProjectionValidationError",
    "validate_projections",
    "validate_record",
]
