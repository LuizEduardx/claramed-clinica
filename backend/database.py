import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "clinica.db"


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db():
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pacientes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            clinica_id INTEGER NOT NULL,
            nome TEXT NOT NULL,
            cpf TEXT NOT NULL,
            data_nascimento TEXT DEFAULT '',
            telefone TEXT DEFAULT '',
            alergias TEXT DEFAULT '',
            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(clinica_id, cpf)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS consultas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            clinica_id INTEGER NOT NULL,
            paciente_id INTEGER NOT NULL,
            data_consulta TEXT NOT NULL,
            horario TEXT NOT NULL,
            modalidade TEXT NOT NULL DEFAULT 'Hora Marcada',
            sintomas TEXT NOT NULL,
            prioridade TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Agendada',
            observacao_medica TEXT DEFAULT '',
            FOREIGN KEY (paciente_id) REFERENCES pacientes(id)
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS auditoria (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            clinica_id INTEGER NOT NULL,
            entidade TEXT NOT NULL,
            entidade_id INTEGER NOT NULL,
            titulo TEXT NOT NULL,
            acao TEXT NOT NULL,
            detalhes TEXT NOT NULL,
            criado_em TEXT NOT NULL
        )
    """)

    conn.commit()
    conn.close()