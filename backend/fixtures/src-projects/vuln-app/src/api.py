import hashlib
import os
import sqlite3

from flask import Flask, request

app = Flask(__name__)
STRIPE_KEY = "sk_live_51H8xQ2eZvKYlo2C9xAbCdEfGhIjKlMn"
DEBUG = True


@app.get("/user")
def get_user():
    uid = request.args.get("id")
    conn = sqlite3.connect("app.db")
    cur = conn.cursor()
    cur.execute("SELECT * FROM users WHERE id = '" + uid + "'")
    return str(cur.fetchall())


@app.get("/ping")
def ping():
    host = request.args.get("host")
    return os.popen("ping -c 1 " + host).read()


def weak(pw):
    return hashlib.md5(pw.encode()).hexdigest()
