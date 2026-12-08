import os
from pathlib import Path

import psycopg
from flask import Flask, request
from psycopg.rows import dict_row
from werkzeug.exceptions import RequestEntityTooLarge


app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 4096

DATABASE = {
    "host": os.environ["DB_HOST"],
    "dbname": os.environ["DB_NAME"],
    "user": os.environ["DB_USER"],
    "password": Path(os.environ["DB_PASSWORD_FILE"]).read_text().strip(),
    "connect_timeout": 3,
    "row_factory": dict_row,
}


def connect():
    return psycopg.connect(**DATABASE)


@app.errorhandler(psycopg.Error)
def database_error(error):
    app.logger.error("Database operation failed: %s", type(error).__name__)
    return {"error": "Az adatbázis átmenetileg nem érhető el."}, 503


@app.errorhandler(RequestEntityTooLarge)
def request_too_large(_error):
    return {"error": "A kérés túl nagy."}, 413


@app.get("/api/health")
def health():
    with connect() as db:
        db.execute("SELECT id FROM books LIMIT 1")
    return {"status": "ok"}


@app.get("/api/books")
def list_books():
    with connect() as db:
        books = db.execute(
            "SELECT id, title, author, finished FROM books ORDER BY id DESC LIMIT 100"
        ).fetchall()
    return {"books": books}


@app.post("/api/books")
def add_book():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "JSON objektumot várunk."}, 400

    title = data.get("title")
    author = data.get("author")
    if not valid_text(title, 160) or not valid_text(author, 120):
        return {"error": "Adj meg egy címet (1–160 karakter) és egy szerzőt (1–120 karakter)."}, 400

    with connect() as db:
        book = db.execute(
            """
            INSERT INTO books (title, author) VALUES (%s, %s)
            RETURNING id, title, author, finished
            """,
            (title.strip(), author.strip()),
        ).fetchone()
    return book, 201


def valid_text(value, max_length):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= max_length:
        return False
    return all(character.isprintable() for character in value.strip())


@app.patch("/api/books/<int:book_id>")
def set_finished(book_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("finished"), bool):
        return {"error": "A finished mező értéke true vagy false lehet."}, 400
    if not 1 <= book_id <= 9223372036854775807:
        return {"error": "A könyv nem található."}, 404

    with connect() as db:
        book = db.execute(
            """
            UPDATE books SET finished = %s WHERE id = %s
            RETURNING id, title, author, finished
            """,
            (data["finished"], book_id),
        ).fetchone()
    if book is None:
        return {"error": "A könyv nem található."}, 404
    return book
