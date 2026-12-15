"""Load the seed files into Postgres. Needs DATABASE_URL and `pip install "psycopg[binary]"`.

Rows are added or updated. Rows removed from the seed files stay in the database.
"""
import os
import subprocess
import sys

import psycopg

from kb import ROOT, read, rows, seed_files

for script in ("validate.py", "test_firmware.py"):
    if subprocess.run([sys.executable, ROOT / "scripts" / script]).returncode:
        sys.exit(f"{script} failed, nothing was loaded.")

with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
    connection.execute((ROOT / "sql" / "001_schema.sql").read_text(encoding="utf-8"))
    files = [(path.stem, path) for _, path in seed_files()]
    files += [(f"firmware/{f['circuit_id']}", ROOT / "firmware" / f["circuit_id"] / f["entry_file"]) for f in rows("firmware")]
    for name, path in files:
        connection.execute(
            "insert into kb.seed_files (name, content) values (%s, %s) "
            "on conflict (name) do update set content = excluded.content, loaded_at = now()",
            (name, read(path)),
        )
    connection.execute((ROOT / "sql" / "002_load.sql").read_text(encoding="utf-8"))
print("Loaded.")
