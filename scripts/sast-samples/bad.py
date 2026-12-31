# The code scan's bad samples in Python.
import hashlib, hmac, os, pickle, random, ssl, subprocess
import requests, yaml
eval(text)  # bad: py-eval
exec(text, {})  # bad: py-eval
subprocess.run(f"ls {d}", shell=True)  # bad: py-shell
os.system("ls " + d)  # bad: py-shell
requests.get(url, verify=False)  # bad: py-tls-off
ctx = ssl._create_unverified_context()  # bad: py-tls-off
ctx.check_hostname = False  # bad: py-tls-off
session_token = "".join(random.choice(A) for _ in range(20))  # bad: py-weak-random
hashlib.md5(data)  # bad: py-weak-hash
hmac.new(key, body, hashlib.sha1)  # bad: py-weak-hash
ip = self.headers.get("X-Forwarded-For", "")  # bad: py-forwarded-for
ip2 = environ["HTTP_X"] or headers["x-forwarded-for"]  # bad: py-forwarded-for
cur.execute(f"select * from t where id = '{i}'")  # bad: py-sql-text
cur.execute("select * from t where id = '%s'" % i)  # bad: py-sql-text
cur.execute("select * from t where id = " + i)  # bad: py-sql-text
cur.execute("select * from t where id = {}".format(i))  # bad: py-sql-text
self.send_header("Access-Control-Allow-Origin", "*")  # bad: py-any-origin
headers = {"Access-Control-Allow-Origin": "*"}  # bad: py-any-origin
pickle.loads(blob)  # bad: py-unsafe-load
yaml.load(text)  # bad: py-unsafe-load
