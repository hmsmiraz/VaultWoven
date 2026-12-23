# /// script
# dependencies = ["flask","pg8000"]
# ///
import hashlib, os, json, pg8000
from contextlib import contextmanager
from flask import Flask, request, Response, abort
app=Flask(__name__)

@contextmanager
def db():
    conn=pg8000.connect(user='postgres',database='postgres',host='127.0.0.1',port=55432,password=os.environ['VW_PASSWORD'])
    try:
        yield conn.cursor()
        conn.commit()
    finally:
        conn.close()

with db() as c:
    c.execute("""CREATE TABLE IF NOT EXISTS originals (
    id uuid primary key,name text,mime text,size integer,sha text,data bytea,created timestamptz default now())""")
app.config['MAX_CONTENT_LENGTH']=10485760
@app.before_request
def check():
    if request.host != '127.0.0.1:8100' or (request.method!='OPTIONS' and request.headers.get('X-Vault')!='local'):
        abort(403)

@app.after_request
def cors(response):
    if request.origin in ['http://localhost:3000','http://127.0.0.1:3000']:
        response.headers['Access-Control-Allow-Origin']=request.origin
        response.headers['Access-Control-Allow-Headers']='X-Vault, Content-Type'
        response.headers['Access-Control-Allow-Methods']='GET, PUT'
    response.headers['Cache-Control']='no-store'
    return response

@app.get('/files')
def files():
    with db() as c:
        c.execute('SELECT id,name,mime,size,sha FROM originals ORDER BY created DESC')
        return [dict(zip(('id','name','mime','size','sha'),r)) for r in c.fetchall()]

@app.put('/files/<uuid:job>')
def save(job):
    data=request.get_data()
    sha=hashlib.sha256(data).hexdigest()
    prior=request.args.get("prior")
    if prior:
        # Compare and swap only opaque vault indexes, never ordinary backups.
        if request.headers.get("Origin") not in ("http://localhost:3000","http://127.0.0.1:3000"):
            abort(403)
        with db() as c:
            c.execute("SELECT name FROM originals WHERE id=%s AND sha=%s FOR UPDATE",(job,prior))
            row=c.fetchone()
            if not row: abort(409)
            for name in [row[0],request.args["name"]]:
                if not name.startswith("VW2:"): abort(400)
                meta=json.loads(name[4:])
                if meta.get("kind")!="vault-index" or meta.get("id")!=str(job): abort(400)
            if meta.get("sha")!=sha: abort(400)
            c.execute("UPDATE originals SET name=%s,data=%s,size=%s,sha=%s WHERE id=%s",
                      (request.args["name"],data,len(data),sha,job))
        return dict(sha=sha)
    with db() as c:
        c.execute('INSERT INTO originals(id,name,mime,size,sha,data) VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING',
            (job,request.args['name'],request.content_type,len(data),sha,data))
        c.execute('SELECT sha FROM originals WHERE id=%s',(job,))
        if c.fetchone()[0]!=sha:
            abort(409)
    return dict(sha=sha)

@app.get('/files/<uuid:job>')
def restore(job):
    with db() as c:
        c.execute('SELECT data FROM originals WHERE id=%s',(job,))
        row=c.fetchone()
    if not row: abort(404)
    return Response(bytes(row[0]),content_type='application/octet-stream')

if __name__ == '__main__': app.run(port=8100)
