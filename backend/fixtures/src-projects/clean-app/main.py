import secrets
from sqlite3 import connect


def find_user(uid: int):
    conn = connect("app.db")
    cur = conn.cursor()
    cur.execute("SELECT * FROM users WHERE id = ?", (uid,))
    return cur.fetchone()


def token():
    return secrets.token_urlsafe(32)
