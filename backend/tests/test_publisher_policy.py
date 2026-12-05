from dataclasses import replace
from datetime import datetime, timedelta, timezone
import unittest
from uuid import UUID

from services.publisher_policy import (
    Acceptance, Agreement, Edition, MANDATORY_USES, Review, Use,
    publishable, use_allowed,
)


class PublisherPolicyTests(unittest.TestCase):
    def setUp(self):
        self.edition = Edition(UUID(int=1), UUID(int=2), "a" * 64)
        self.agreement = Agreement("test-v1", "b" * 64, True)
        now = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.acceptance = Acceptance(
            self.edition, self.edition.author_id, self.agreement.version,
            self.agreement.text_sha256, MANDATORY_USES, now, True, False,
        )
        self.review = Review(
            self.edition, UUID(int=3), now + timedelta(days=1),
            MANDATORY_USES, "synthetic-evidence", True, True,
        )

    def can_publish(self, **changes):
        params = dict(edition=self.edition, agreement=self.agreement,
                      acceptance=self.acceptance, review=self.review, withdrawn=False)
        params.update(changes)
        return publishable(**params)

    def test_complete_record_is_eligible_only_after_review(self):
        self.assertTrue(self.can_publish())
        self.assertFalse(self.can_publish(review=None))
        self.assertFalse(self.can_publish(acceptance=None))
        self.assertFalse(self.can_publish(review=replace(self.review, editorial_approved=False)))

    def test_every_mandatory_use_requires_both_grant_and_clearance(self):
        for use in MANDATORY_USES:
            with self.subTest(use=use):
                self.assertFalse(self.can_publish(acceptance=replace(
                    self.acceptance, scopes=MANDATORY_USES - {use})))
                self.assertFalse(self.can_publish(review=replace(
                    self.review, cleared_uses=MANDATORY_USES - {use})))

    def test_agreement_content_and_manuscript_are_bound(self):
        self.assertFalse(self.can_publish(agreement=replace(self.agreement, approved=False)))
        self.assertFalse(self.can_publish(agreement=replace(self.agreement, text_sha256="c" * 64)))
        self.assertFalse(self.can_publish(edition=replace(self.edition, manuscript_sha256="d" * 64)))
        self.assertFalse(self.can_publish(agreement=replace(self.agreement, version="test-v2")))

    def test_signer_and_underlying_rights_must_be_verified(self):
        self.assertFalse(self.can_publish(acceptance=replace(self.acceptance, signer_id=UUID(int=4))))
        self.assertFalse(self.can_publish(acceptance=replace(self.acceptance, rights_holder_attested=False)))
        self.assertFalse(self.can_publish(review=replace(self.review, underlying_rights_checked=False)))
        self.assertFalse(self.can_publish(review=replace(self.review, evidence_ref=" ")))

    def test_stale_review_and_withdrawal_deny(self):
        self.assertFalse(self.can_publish(review=replace(
            self.review, approved_at=self.acceptance.signed_at - timedelta(seconds=1))))
        self.assertFalse(self.can_publish(withdrawn=True))

    def test_draft_and_external_provider_are_not_automatically_authorized(self):
        def allowed(use, *, published=True, withdrawn=False, acceptance=None, review=None):
            return use_allowed(use, self.edition, self.agreement,
                               acceptance or self.acceptance, review or self.review,
                               published=published, withdrawn=withdrawn)
        self.assertTrue(allowed(Use.TRAIN))
        self.assertFalse(allowed(Use.TRAIN, published=False))
        self.assertFalse(allowed(Use.RETRIEVAL, withdrawn=True))
        self.assertFalse(allowed(Use.EXTERNAL_LLM))
        grant = replace(self.acceptance, scopes=MANDATORY_USES | {Use.EXTERNAL_LLM})
        clear = replace(self.review, cleared_uses=MANDATORY_USES | {Use.EXTERNAL_LLM})
        self.assertFalse(allowed(Use.EXTERNAL_LLM, acceptance=grant))
        self.assertFalse(allowed(Use.EXTERNAL_LLM, review=clear))
        self.assertTrue(allowed(Use.EXTERNAL_LLM, acceptance=grant, review=clear))


if __name__ == "__main__":
    unittest.main()
