"""
Run the whole backend on fake, offline data (same formats as the real APIs).
Useful for working on the frontend without internet or an API key.

    cd backend
    python -m tests.fake_server        # then open the frontend as usual
"""
import os
import tempfile

# Keep fake data away from your real saved downloads (backend/data/last_good)
os.environ.setdefault("DASHBOARD_DATA_DIR", tempfile.mkdtemp(prefix="dashboard-fake-"))

import uvicorn

import main
from tests.fake_sources import install

install(main)
from tests import fake_sources
if os.environ.get("FAKE_IMF_BLOCKED"):   # FAKE_IMF_BLOCKED=1 python -m tests.fake_server
    fake_sources.IMF_BLOCKED = True
if os.environ.get("FAKE_BIS_DOWN"):      # FAKE_BIS_DOWN=1 python -m tests.fake_server
    fake_sources.BIS_DOWN = True

if __name__ == "__main__":
    uvicorn.run(main.app, host="127.0.0.1", port=8000, log_level="warning")
