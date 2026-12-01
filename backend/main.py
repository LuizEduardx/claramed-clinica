import re
import unicodedata
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from database import get_connection, init_db

app = FastAPI(title="API Clínica MVP")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

class ConsultaInput(BaseModel):
    clinica_id: int
    paciente_nome: str
    cpf: str
    horario: str
    sintomas: str

class AtendimentoInput(BaseModel):
    observacao_medica: str = ""

def normalizar_texto(texto: str) -> str:
    sem_acento = "".join(
        c for c in unicodedata.normalize("NFD", texto)
        if unicodedata.category(c) != "Mn"
    )
    return sem_acento.lower().strip()

def limpar_cpf(cpf: str) -> str:
    return re.sub(r"\D", "", cpf)

def validar_cpf(cpf: str) -> bool:
    if len(cpf) != 11 or cpf == cpf[0] * 11:
        return False

    for i in range(9, 11):
        soma = sum(int(cpf[num]) * ((i + 1) - num) for num in range(i))
        digito = ((soma * 10) % 11) % 10
        if digito != int(cpf[i]):
            return False
    return True

def mascarar_cpf(cpf: str) -> str:
    digitos = limpar_cpf(cpf)
    if len(digitos) == 11:
        return f"***.{digitos[3:6]}.{digitos[6:9]}-**"
    return "***.***.***-**"

def classificar_prioridade(sintomas: str) -> str:
    texto = normalizar_texto(sintomas)
    palavras_urgentes = [
        "parada cardiaca", "infarto", "avc", "convulsao",
        "dor no peito", "falta de ar", "desmaio", "sangramento",
        "hemorragia", "febre alta", "inconsciente"
    ]
    palavras_medias = [
        "febre", "dor forte", "tontura", "vomito",
        "pressao alta", "falta de apetite", "enxaqueca"
    ]

    if any(p in texto for p in palavras_urgentes):
        return "Urgente"
    if any(p in texto for p in palavras_medias):
        return "Média"
    return "Baixa"

@app.post("/consultas")
def criar_consulta(dados: ConsultaInput):
    cpf_limpo = limpar_cpf(dados.cpf)
    if not validar_cpf(cpf_limpo):
        raise HTTPException(status_code=400, detail="CPF inválido. Verifique os números digitados.")

    conn = get_connection()
    cursor = conn.cursor()

    # 1. Bloqueia divergência de titularidade sem expor o nome cadastrado (Anti-Enumeração / LGPD)
    cursor.execute(
        "SELECT paciente_nome FROM consultas WHERE clinica_id = ? AND cpf = ? LIMIT 1",
        (dados.clinica_id, cpf_limpo)
    )
    registro_existente = cursor.fetchone()
    if registro_existente and normalizar_texto(registro_existente["paciente_nome"]) != normalizar_texto(dados.paciente_nome):
        conn.close()
        raise HTTPException(
            status_code=400,
            detail="Os dados informados não conferem com o cadastro existente para este CPF."
        )

    # 2. Impede duplicidade de agendamento ativo sem vazar o horário marcado
    cursor.execute(
        """
        SELECT id FROM consultas 
        WHERE clinica_id = ? AND cpf = ? AND status = 'Aguardando'
        """,
        (dados.clinica_id, cpf_limpo)
    )
    if cursor.fetchone():
        conn.close()
        raise HTTPException(
            status_code=400,
            detail="Já existe um agendamento ativo para este CPF nesta unidade."
        )

    # 3. Impede choque de horário na mesma unidade
    cursor.execute(
        """
        SELECT id FROM consultas 
        WHERE clinica_id = ? AND horario = ? AND status = 'Aguardando'
        """,
        (dados.clinica_id, dados.horario)
    )
    if cursor.fetchone():
        conn.close()
        raise HTTPException(
            status_code=400,
            detail=f"O horário {dados.horario} já está reservado nesta unidade."
        )

    prioridade = classificar_prioridade(dados.sintomas)
    cursor.execute(
        """
        INSERT INTO consultas (clinica_id, paciente_nome, cpf, horario, sintomas, prioridade)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (dados.clinica_id, dados.paciente_nome.strip(), cpf_limpo, dados.horario, dados.sintomas.strip(), prioridade)
    )
    conn.commit()
    conn.close()
    return {"mensagem": "Consulta agendada", "prioridade_calculada": prioridade}

@app.get("/consultas/{clinica_id}")
def listar_consultas(clinica_id: int):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        """
        SELECT * FROM consultas 
        WHERE clinica_id = ?
        ORDER BY 
            CASE status WHEN 'Aguardando' THEN 1 ELSE 2 END,
            CASE prioridade WHEN 'Urgente' THEN 1 WHEN 'Média' THEN 2 ELSE 3 END,
            horario ASC
        """,
        (clinica_id,)
    )
    rows = cursor.fetchall()
    conn.close()

    resultado = []
    for row in rows:
        item = dict(row)
        item["cpf"] = mascarar_cpf(item["cpf"])
        resultado.append(item)
    return resultado

@app.patch("/consultas/{consulta_id}/atender")
def concluir_atendimento(consulta_id: int, dados: AtendimentoInput):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE consultas SET status = 'Atendida', observacao_medica = ? WHERE id = ?",
        (dados.observacao_medica.strip(), consulta_id)
    )
    conn.commit()
    conn.close()
    return {"mensagem": "Atendimento concluído"}
