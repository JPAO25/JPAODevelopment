# The code scan's good samples in Python: safe ways to do the same things, and near misses.
import ast, hashlib, hmac, json, random, secrets, ssl, subprocess
import requests, yaml
ast.literal_eval(text)  # good: py-eval
model.eval()  # good: py-eval
subprocess.run(["ls", d], check=True)  # good: py-shell
requests.get(url, verify=True)  # good: py-tls-off
ctx = ssl.create_default_context()  # good: py-tls-off
session_token = secrets.token_urlsafe(32)  # good: py-weak-random
delay = random.uniform(0, 1)  # good: py-weak-random
hashlib.sha256(data)  # good: py-weak-hash
hashlib.md5(data, usedforsecurity=False)  # good: py-weak-hash
hmac.new(key, body, hashlib.sha256)  # good: py-weak-hash
ip = self.headers.get("X-Real-IP", "")  # good: py-forwarded-for
cur.execute("select * from t where id = %s", (i,))  # good: py-sql-text
self.send_header("Access-Control-Allow-Origin", "https://app.example.com")  # good: py-any-origin
json.loads(blob)  # good: py-unsafe-load
yaml.safe_load(text)  # good: py-unsafe-load
yaml.load(text, Loader=yaml.SafeLoader)  # good: py-unsafe-load
