"""Check a staged product batch and its SQL files without opening a writable file."""

import csv
import json
import pathlib
import sqlite3
import sys
from collections import Counter

root = pathlib.Path(sys.argv[1]).resolve()
staging = pathlib.Path(sys.argv[2]).resolve()
original = root / "original.sqlite"


def connect(file):
    return sqlite3.connect(file.as_uri() + "?mode=ro", uri=True)


def rows(connection):
    connection.row_factory = sqlite3.Row
    return {
        row["slug"]: dict(row)
        for row in connection.execute("SELECT * FROM submissions")
    }


def changes(connection, name):
    previous = connection.total_changes
    connection.executescript((root / name).read_text())
    return connection.total_changes - previous


with connect(original) as before, connect(staging) as after:
    old = rows(before)
    actual = rows(after)
    assert set(old) == set(actual)
    excluded = {
        r[0]
        for r in before.execute(
            "SELECT slug FROM tool_overrides WHERE hidden OR removed"
        )
    }
    expected = {
        s
        for s, row in old.items()
        if row["status"] == "approved"
        and row["listing_type"] == "website"
        and s not in excluded
    }
    with (root / "review.tsv").open() as log:
        audit = {r["slug"]: r for r in csv.DictReader(log, delimiter="\t")}
    assert set(audit) == expected
    updated = {s for s in actual if old[s] != actual[s]}
    assert updated == {s for s, entry in audit.items() if entry["fields"]}
    stats = Counter()
    for s in updated:
        assert {k for k in old[s] if old[s][k] != actual[s][k]} == {"detail_en"}, s
        original_detail = json.loads(old[s]["detail_en"] or "{}")
        detail = json.loads(actual[s]["detail_en"])
        assert "hashes" not in detail
        for key, value in original_detail.items():
            if not value or key == "content_modified":
                continue
            if key == "pricing" and isinstance(value, dict):
                for name, prior in value.items():
                    if prior:
                        assert detail[key][name] == prior, (s, name)
            elif key in ("features", "use_cases") and isinstance(value, list):
                assert len(detail[key]) >= len(value)
                for prior, current in zip(value, detail[key]):
                    if isinstance(prior, dict):
                        assert all(
                            current.get(k) == v
                            for k, v in prior.items()
                            if k != "desc" or v
                        ), (s, key)
                    else:
                        assert current == prior
            elif isinstance(value, list):
                assert value == detail[key][: len(value)], (s, key)
            else:
                assert value == detail[key], (s, key)
        fields = set(audit[s]["fields"].split(","))
        stats.update(fields)
        if "pricing" in fields:
            stats["new_pricing_label"] += bool(
                detail["pricing"].get("label")
            ) and not bool((original_detail.get("pricing") or {}).get("label"))
        if "overview" in fields:
            assert 100 <= len(detail["overview"].split()) <= 150, s
        if (
            3 <= len(detail.get("features", [])) <= 5
            and all(f.get("desc") and f.get("title") for f in detail["features"])
            and (detail.get("pricing") or {}).get("label")
            and len(detail.get("pros", [])) >= 2
            and detail.get("cons")
        ):
            stats["features_price_balance"] += 1
            if (
                2 <= len(detail.get("use_cases", [])) <= 3
                and 100
                <= len((detail.get("overview") or actual[s]["long_desc"]).split())
                <= 150
            ):
                stats["complete"] += 1
    # Reapply, reverse, and simulate a concurrent edit on an in-memory clone only.
    ram = sqlite3.connect(":memory:")
    before.backup(ram)
    assert changes(ram, "changes.sql") == len(updated)
    assert rows(ram) == actual
    assert changes(ram, "changes.sql") == 0
    assert changes(ram, "rollback.sql") == len(updated)
    assert rows(ram) == old
    if updated:
        ram.execute(
            "UPDATE submissions SET updated_at=updated_at+1 WHERE slug=?",
            (sorted(updated)[0],),
        )
        assert changes(ram, "changes.sql") == len(updated) - 1
    print(
        json.dumps(
            dict(
                rows=len(expected),
                updated=len(updated),
                fields=dict(stats),
                decisions=dict(Counter(v["decision"] for v in audit.values())),
                sql="forward, repeat, rollback, stale edit verified",
            )
        )
    )
