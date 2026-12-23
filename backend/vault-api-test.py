# /// script
# dependencies = ["flask","pg8000"]
# ///
from pathlib import Path
import hashlib, json, os, uuid
from contextlib import contextmanager

os.environ["VW_PASSWORD"] = Path(".local/key").read_text()
import api

with api.db() as cursor:
    cursor.execute("CREATE TEMP TABLE originals (LIKE public.originals INCLUDING ALL)")
    cursor.execute("SET LOCAL search_path TO pg_temp")
    @contextmanager
    def isolated():
        yield cursor
    api.db = isolated
    client = api.app.test_client()
    headers = {"Host":"127.0.0.1:8100","Origin":"http://localhost:3000","X-Vault":"local"}
    key = str(uuid.uuid4())
    path = "/files/" + key
    def put(data, prior="", kind="vault-index"):
        meta = dict(id=key, kind=kind, sha=hashlib.sha256(data).hexdigest())
        return client.put(path, data=data, headers=headers, query_string=dict(prior=prior,name="VW2:"+json.dumps(meta)))
    assert client.get("/files",headers=headers).json == []
    prior = put(b"first").json["sha"]
    assert put(b"other",prior,"sealed").status_code == 400
    assert put(b"second",prior).status_code == 200
    assert put(b"stale",prior).status_code == 409
    assert client.get(path,headers=headers).data == b"second"
    print("PostgreSQL temporary vault index update and conflict tests passed")
