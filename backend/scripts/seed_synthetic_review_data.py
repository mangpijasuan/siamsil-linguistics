"""Synthetic review data for LOCAL Owner Studio verification only: placeholder text, no language data.

Refuses (with an explicit error, never an assert that Python's -O would remove) unless the database is named
siamsil_studio and holds no dictionary rows at all: no sources, entries or senses. Creates 40 entries and 70 senses, then
uses the Review Center repository to approve, reject, defer, edit (stale approvals) and put senses in review, so every
state the Studio shows is produced by the real code. Everything is one transaction: either the whole fixture is
there afterwards or nothing is. Run from backend/ with SIAMSIL_DATABASE_URL set.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from database import get_database_engine  # noqa: E402
from dictionary.review_repository import DictionaryReviewRepository  # noqa: E402
from models import DictionaryEntry, DictionaryEquivalent, DictionarySense, DictionarySource  # noqa: E402

DATABASE = "siamsil_studio"
ENTRIES = 40
SENSES = 70
BASE = 800000


def sense_id(n: int) -> str:
    return f"ZS-{BASE + n}"


def seed(session: Session) -> None:
    session.add(DictionarySource(
        id="synthetic_src", title="Synthetic source (placeholder)", file_name="synthetic.x", sha256="a" * 64,
        rights_key="synthetic", rights={"status": "needs_review", "display": "needs_review", "note": "internal"},
        records=SENSES))
    for e in range(1, ENTRIES + 1):
        pos = "n." if e % 3 else "v."
        session.add(DictionaryEntry(id=f"ZE-{BASE + e}", headword=f"headword-{e:03d}", match_key=f"headword-{e:03d}",
                                    part_of_speech=pos, pos_key=pos, entry_type="word"))
    session.flush()
    number = 0
    for e in range(1, ENTRIES + 1):
        for k in (1, 2):
            if number >= SENSES:
                break
            number += 1
            session.add(DictionarySense(
                id=sense_id(number), entry_id=f"ZE-{BASE + e}", source_id="synthetic_src", source_record_id=sense_id(number),
                sense_number=k, definition_en=f"Placeholder definition {number}", usage_tier="A" if number % 2 else "B",
                raw={"synthetic": True}))
            session.flush()
            session.add(DictionaryEquivalent(sense_id=sense_id(number), language="ctd", kind="equivalent", position=1,
                                             text=f"ZOMI_PLACEHOLDER_{number}"))
    session.flush()
    if number != SENSES:
        raise SystemExit(f"internal error: seeded {number} senses, expected {SENSES}")

    repo = DictionaryReviewRepository(session)

    def state(i: int):
        return repo.state(sense_id(i))

    for i in range(1, 9):  # approved
        x = state(i)
        repo.decide_sense(sense_id(i), "approve", expected_row_version=x.row_version, expected_content_hash=x.content_hash)
    for i in (1, 2):  # approved, then edited: the approval is stale
        x = state(i)
        repo.edit_sense(sense_id(i), {"definition_en": f"Edited placeholder {i}"}, expected_row_version=x.row_version,
                        expected_content_hash=x.content_hash)
    for i in range(9, 13):  # rejected
        x = state(i)
        repo.decide_sense(sense_id(i), "reject", expected_row_version=x.row_version, expected_content_hash=x.content_hash,
                          reason="placeholder reason")
    for i in range(13, 17):  # deferred
        x = state(i)
        repo.decide_sense(sense_id(i), "defer", expected_row_version=x.row_version, expected_content_hash=x.content_hash,
                          reason="placeholder")
    for i in range(17, 21):  # in review (edited)
        x = state(i)
        repo.edit_sense(sense_id(i), {"domain": "placeholder-domain"}, expected_row_version=x.row_version,
                        expected_content_hash=x.content_hash)


def main() -> int:
    engine = get_database_engine()
    if engine is None or engine.url.database != DATABASE:
        print(f"refused: this script only seeds a database named {DATABASE}")
        return 2
    with Session(engine) as session:
        for model in (DictionarySource, DictionaryEntry, DictionarySense):
            if session.scalar(select(func.count()).select_from(model)):
                print("refused: the dictionary already holds rows; use an empty database")
                return 2
        try:
            seed(session)
            session.commit()  # one transaction: all of it or none of it
        except BaseException:
            session.rollback()
            raise
    print("seeded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
