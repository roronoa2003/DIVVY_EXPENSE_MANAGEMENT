PYTHON ?= python3

.PHONY: backend db-up db-check

db-up:
	$(PYTHON) database/scripts/db.py up

db-check: db-up .venv/bin/uvicorn
	set -a; . ./.env.synthetic; set +a; \
	.venv/bin/python -c 'from backend.core.database import check_connection; check_connection(); print("MySQL driver connection succeeded.")'

.venv/bin/uvicorn: requirements.txt
	$(PYTHON) -m venv .venv
	.venv/bin/python -m pip install -r requirements.txt

backend: db-up .venv/bin/uvicorn
	set -a; . ./.env.synthetic; set +a; \
	DIVVY_ALLOW_DEMO_LOGIN=1 .venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 4111 --reload
