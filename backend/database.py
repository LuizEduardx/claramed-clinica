import sqlite3

def get_connection():
    conn = sqlite3.connect("clinica.db")
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS consultas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            clinica_id INTEGER NOT NULL,
            paciente_nome TEXT NOT NULL,
            cpf TEXT NOT NULL,
            horario TEXT NOT NULL,
            sintomas TEXT NOT NULL,
            prioridade TEXT NOT NULL,
            status TEXT DEFAULT 'Aguardando',
            observacao_medica TEXT DEFAULT ''
        )
    """)
    conn.commit()
    conn.close()
    