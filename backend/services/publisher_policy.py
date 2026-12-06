"""Publisher policy primitives; no runtime publishing or data export is enabled.

All inputs must originate from trusted server-side records. In particular,
cleared_uses are the output of the existing rights-policy checker, never a
client assertion. This module is not an authorization or payment endpoint.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import Enum
import re
from uuid import UUID


class Use(str, Enum):
    DISPLAY = "display"
    REDISTRIBUTE = "redistribute"
    RETRIEVAL = "retrieval"
    LOCAL_EMBEDDINGS = "local_embeddings"
    TRAIN = "train"
    COMMERCIAL_INFERENCE = "commercial_inference"
    EXTERNAL_LLM = "external_llm"


# External providers need separate permission, not mandatory author consent.
MANDATORY_USES = frozenset({
    Use.DISPLAY, Use.REDISTRIBUTE, Use.RETRIEVAL, Use.LOCAL_EMBEDDINGS,
    Use.TRAIN, Use.COMMERCIAL_INFERENCE,
})


def _digest(value: str) -> bool:
    return isinstance(value, str) and bool(re.fullmatch(r"[0-9a-f]{64}", value))


def _aware(value: datetime) -> bool:
    return isinstance(value, datetime) and value.tzinfo is not None and value.utcoffset() is not None


@dataclass(frozen=True)
class Edition:
    edition_id: UUID
    author_id: UUID
    manuscript_sha256: str


@dataclass(frozen=True)
class Agreement:
    version: str
    text_sha256: str
    # Set only after approval of the exact agreement by the platform owner.
    approved: bool


@dataclass(frozen=True)
class Acceptance:
    edition: Edition
    signer_id: UUID
    agreement_version: str
    agreement_sha256: str
    scopes: frozenset[Use]
    signed_at: datetime
    rights_holder_attested: bool
    contains_third_party_material: bool


@dataclass(frozen=True)
class Review:
    edition: Edition
    reviewer_id: UUID
    approved_at: datetime
    cleared_uses: frozenset[Use]
    # Evidence reference points to a private receipt and valid per-use decisions.
    evidence_ref: str
    editorial_approved: bool
    underlying_rights_checked: bool


def publishable(
    edition: Edition,
    agreement: Agreement,
    acceptance: Acceptance | None,
    review: Review | None,
    *,
    withdrawn: bool,
) -> bool:
    """Fail closed for missing, stale, withdrawn, or incomplete evidence."""
    if withdrawn or not agreement.approved or not agreement.version.strip():
        return False
    if not _digest(edition.manuscript_sha256) or not _digest(agreement.text_sha256):
        return False
    if acceptance is None or review is None:
        return False
    if acceptance.edition != edition or review.edition != edition:
        return False
    if acceptance.signer_id != edition.author_id or not acceptance.rights_holder_attested:
        return False
    if (acceptance.agreement_version != agreement.version
            or acceptance.agreement_sha256 != agreement.text_sha256):
        return False
    if not _aware(acceptance.signed_at) or not _aware(review.approved_at):
        return False
    if review.approved_at < acceptance.signed_at:
        return False
    if not review.editorial_approved or not review.underlying_rights_checked or not review.evidence_ref.strip():
        return False
    return MANDATORY_USES <= acceptance.scopes and MANDATORY_USES <= review.cleared_uses


def use_allowed(
    use: Use,
    edition: Edition,
    agreement: Agreement,
    acceptance: Acceptance | None,
    review: Review | None,
    *,
    published: bool,
    withdrawn: bool,
) -> bool:
    """A published edition can be used only within BOTH recorded scopes.

    This is a necessary gate for future callers, not permission to access a
    reader's paid book or to bypass external-provider and export controls.
    """
    if not published or not publishable(edition, agreement, acceptance, review, withdrawn=withdrawn):
        return False
    assert acceptance is not None and review is not None
    return isinstance(use, Use) and use in acceptance.scopes and use in review.cleared_uses
