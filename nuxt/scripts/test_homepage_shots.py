import io
import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import Image

from homepage_shots import compress, homepage
from publish_shots import QUERY, publish, statement


class HomepageShotsTest(unittest.TestCase):
    def test_only_public_website_urls(self):
        self.assertEqual(homepage("http://Example.org/en?ref=ad#section"), "https://example.org/en")
        for host in ["localhost", "127.0.0.1", "a:pass@example.org", "example.org:22",
                     "apps.apple.com", "play.google.com", "dirtool.com", "www.dirtool.com"]:
            with self.subTest(host=host), self.assertRaises(ValueError):
                homepage("https://" + host)

    def test_empty_capture(self):
        buf = io.BytesIO()
        Image.new("RGB", (1440, 900), "white").save(buf, "PNG")
        with self.assertRaisesRegex(ValueError, "blank"):
            compress(buf.getvalue())

    def test_no_overwrite_and_conditional_rollback(self):
        db = sqlite3.connect(":memory:")
        db.row_factory = sqlite3.Row
        db.executescript("""
        CREATE TABLE submissions(slug, url, status, listing_type, shots, updated_at);
        CREATE TABLE dir_tool(slug, url, status, shots, updated_at);
        CREATE TABLE dir_tool_tr(slug, locale, name);
        CREATE TABLE tool_overrides(slug, hidden, removed);
        INSERT INTO submissions VALUES
          ('a','https://a.example','approved','website','',1),
          ('b','https://b.example','approved','website','["own.png"]',1),
          ('c','https://c.example','approved','app','',1),
          ('d','https://d.example','pending','website','',1),
          ('e','https://e.example','approved','website','[]',1);
        INSERT INTO tool_overrides VALUES('e',1,0);
        """)
        rows = db.execute(QUERY).fetchall()
        self.assertEqual([r["slug"] for r in rows], ["a"])
        row = dict(rows[0], file="a"*24 + ".webp")
        write = statement(row, 2)
        undo = statement(row, 2, rollback=True)
        self.assertEqual(db.execute(write).fetchone()[0], "a")
        self.assertEqual(db.execute(write).fetchall(), [])
        self.assertEqual(db.execute(undo).fetchone()[0], "a")
        self.assertEqual(db.execute(QUERY).fetchone()["shots"], "")
        db.execute("UPDATE submissions SET shots='user' WHERE slug='a'")
        self.assertEqual(db.execute(write).fetchall(), [])
        self.assertEqual(db.execute(undo).fetchall(), [])

    def test_partial_archive_stops_before_deploy(self):
        with TemporaryDirectory() as folder, patch("publish_shots.subprocess.run") as command:
            state = Path(folder)
            (state / "inventory.json").write_text('["missing.webp"]')
            with self.assertRaisesRegex(RuntimeError, "restore"):
                publish(state, state, [], 1)
            command.assert_not_called()


if __name__ == "__main__":
    unittest.main()
