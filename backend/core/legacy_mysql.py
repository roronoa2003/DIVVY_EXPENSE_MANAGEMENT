import json
import subprocess

MYSQL_CONTAINER = 'divvy-synthetic-mysql'


def _run(sql):
    command = ('export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --default-character-set=utf8mb4 '
               '--batch --raw --skip-column-names -u"$MYSQL_USER" -D"$MYSQL_DATABASE"')
    return subprocess.run(['docker', 'exec', '-i', MYSQL_CONTAINER, 'sh', '-c', command],
                          input="SET SESSION time_zone = '+00:00';\n" + sql,
                          capture_output=True, text=True, timeout=20, check=True).stdout


def mysql(sql):
    return [json.loads(line) for line in _run(sql).splitlines() if line.strip()]
