import json
import re
import unicodedata
from datetime import date, datetime
from typing import Optional
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from database import get_connection, init_db

app = FastAPI(title="API Claramed • Gestão Clínica")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()


class PacienteInput(BaseModel):
    clinica_id: int
    nome: str
    cpf: str
    data_nascimento: str = ""
    telefone: str = ""
    alergias: str = ""


class PacienteUpdateInput(BaseModel):
    nome: str
    cpf: str = ""
    data_nascimento: str = ""
    telefone: str = ""
    alergias: str = ""


class ConsultaInput(BaseModel):
    clinica_id: int
    paciente_id: int
    data_consulta: str
    horario: str = ""
    modalidade: str = "Hora Marcada"
    sintomas: str


class ConsultaUpdateInput(BaseModel):
    data_consulta: str
    horario: str
    modalidade: str
    sintomas: str


class StatusInput(BaseModel):
    status: str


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


def formatar_data_br(iso: str) -> str:
    if not iso or "-" not in iso:
        return iso or "Não informado"
    partes = iso.split("-")
    if len(partes) == 3:
        return f"{partes[2]}/{partes[1]}/{partes[0]}"
    return iso


def calcular_idade(data_nascimento: str) -> Optional[int]:
    if not data_nascimento:
        return None
    try:
        nasc = datetime.strptime(data_nascimento, "%Y-%m-%d").date()
        hoje = date.today()
        return hoje.year - nasc.year - ((hoje.month, hoje.day) < (nasc.month, nasc.day))
    except ValueError:
        return None


def formatar_paciente(row) -> dict:
    item = dict(row)
    item["cpf_mascarado"] = mascarar_cpf(item["cpf"])
    item["idade"] = calcular_idade(item.get("data_nascimento", ""))
    del item["cpf"]
    return item


def registrar_auditoria(
    cursor,
    clinica_id: int,
    entidade: str,
    entidade_id: int,
    titulo: str,
    acao: str,
    itens_detalhes: list[str],
) -> None:
    agora = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cursor.execute(
        """
        INSERT INTO auditoria (clinica_id, entidade, entidade_id, titulo, acao, detalhes, criado_em)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            clinica_id,
            entidade,
            entidade_id,
            titulo,
            acao,
            json.dumps(itens_detalhes, ensure_ascii=False),
            agora,
        ),
    )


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


# ==================== ROTAS DE PACIENTES ====================

@app.post("/pacientes")
def cadastrar_paciente(dados: PacienteInput):
    nome_limpo = dados.nome.strip()
    if len(nome_limpo) < 3:
        raise HTTPException(status_code=400, detail="Informe o nome completo do paciente.")

    cpf_limpo = limpar_cpf(dados.cpf)
    if not validar_cpf(cpf_limpo):
        raise HTTPException(status_code=400, detail="CPF inválido. Verifique os números digitados.")

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        "SELECT id FROM pacientes WHERE clinica_id = ? AND cpf = ?",
        (dados.clinica_id, cpf_limpo)
    )
    if cursor.fetchone():
        conn.close()
        raise HTTPException(
            status_code=400,
            detail="Já existe um paciente cadastrado com este CPF nesta unidade."
        )

    nasc = dados.data_nascimento.strip()
    tel = dados.telefone.strip()
    alergias = dados.alergias.strip()

    cursor.execute(
        """
        INSERT INTO pacientes (clinica_id, nome, cpf, data_nascimento, telefone, alergias)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (dados.clinica_id, nome_limpo, cpf_limpo, nasc, tel, alergias)
    )
    paciente_id = cursor.lastrowid

    detalhes = ["Ficha cadastral criada na unidade"]
    if nasc:
        detalhes.append(f"Nascimento: {formatar_data_br(nasc)}")
    if tel:
        detalhes.append(f"Telefone: {tel}")
    if alergias:
        detalhes.append(f"Alergias: {alergias}")

    registrar_auditoria(
        cursor,
        dados.clinica_id,
        "Paciente",
        paciente_id,
        f"{nome_limpo} ({mascarar_cpf(cpf_limpo)})",
        "Criação",
        detalhes,
    )

    conn.commit()

    cursor.execute("SELECT * FROM pacientes WHERE id = ?", (paciente_id,))
    novo_paciente = formatar_paciente(cursor.fetchone())
    conn.close()

    return {"mensagem": "Paciente cadastrado com sucesso", "paciente": novo_paciente}


@app.put("/pacientes/{paciente_id}")
def editar_paciente(paciente_id: int, dados: PacienteUpdateInput):
    nome_limpo = dados.nome.strip()
    if len(nome_limpo) < 3:
        raise HTTPException(status_code=400, detail="Informe o nome completo do paciente.")

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM pacientes WHERE id = ?", (paciente_id,))
    atual = cursor.fetchone()
    if not atual:
        conn.close()
        raise HTTPException(status_code=404, detail="Paciente não encontrado.")

    cpf_final = atual["cpf"]
    if dados.cpf.strip() and "*" not in dados.cpf:
        cpf_limpo = limpar_cpf(dados.cpf)
        if not validar_cpf(cpf_limpo):
            conn.close()
            raise HTTPException(status_code=400, detail="CPF inválido. Verifique os números digitados.")

        cursor.execute(
            "SELECT id FROM pacientes WHERE clinica_id = ? AND cpf = ? AND id != ?",
            (atual["clinica_id"], cpf_limpo, paciente_id)
        )
        if cursor.fetchone():
            conn.close()
            raise HTTPException(
                status_code=400,
                detail="Outro paciente já está cadastrado com este CPF nesta unidade."
            )
        cpf_final = cpf_limpo

    nasc_novo = dados.data_nascimento.strip()
    tel_novo = dados.telefone.strip()
    alergias_novo = dados.alergias.strip()

    alteracoes: list[str] = []
    if atual["nome"] != nome_limpo:
        alteracoes.append(f"Nome: {atual['nome']} → {nome_limpo}")
    if atual["cpf"] != cpf_final:
        alteracoes.append(f"CPF: {mascarar_cpf(atual['cpf'])} → {mascarar_cpf(cpf_final)}")
    if (atual["data_nascimento"] or "") != nasc_novo:
        alteracoes.append(
            f"Nascimento: {formatar_data_br(atual['data_nascimento'])} → {formatar_data_br(nasc_novo)}"
        )
    if (atual["telefone"] or "") != tel_novo:
        alteracoes.append(
            f"Telefone: {atual['telefone'] or 'Vazio'} → {tel_novo or 'Vazio'}"
        )
    if (atual["alergias"] or "") != alergias_novo:
        alteracoes.append(
            f"Alergias: {atual['alergias'] or 'Nenhuma'} → {alergias_novo or 'Nenhuma'}"
        )

    cursor.execute(
        """
        UPDATE pacientes
        SET nome = ?, cpf = ?, data_nascimento = ?, telefone = ?, alergias = ?
        WHERE id = ?
        """,
        (nome_limpo, cpf_final, nasc_novo, tel_novo, alergias_novo, paciente_id)
    )

    if alteracoes:
        registrar_auditoria(
            cursor,
            atual["clinica_id"],
            "Paciente",
            paciente_id,
            f"{nome_limpo} ({mascarar_cpf(cpf_final)})",
            "Edição",
            alteracoes,
        )

    conn.commit()

    cursor.execute("SELECT * FROM pacientes WHERE id = ?", (paciente_id,))
    atualizado = formatar_paciente(cursor.fetchone())
    conn.close()

    return {"mensagem": "Cadastro do paciente atualizado", "paciente": atualizado}


@app.delete("/pacientes/{paciente_id}")
def excluir_paciente(paciente_id: int):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM pacientes WHERE id = ?", (paciente_id,))
    paciente = cursor.fetchone()
    if not paciente:
        conn.close()
        raise HTTPException(status_code=404, detail="Paciente não encontrado.")

    cursor.execute("SELECT COUNT(*) AS total FROM consultas WHERE paciente_id = ?", (paciente_id,))
    total_consultas = cursor.fetchone()["total"]
    if total_consultas > 0:
        conn.close()
        raise HTTPException(
            status_code=400,
            detail=f"Não é possível excluir: este paciente possui {total_consultas} atendimento(s) no histórico."
        )

    detalhes = [
        "Cadastro removido definitivamente do diretório",
        f"Nascimento: {formatar_data_br(paciente['data_nascimento'])}",
        f"Telefone: {paciente['telefone'] or 'Não informado'}",
    ]
    if paciente["alergias"]:
        detalhes.append(f"Alergias registradas: {paciente['alergias']}")

    registrar_auditoria(
        cursor,
        paciente["clinica_id"],
        "Paciente",
        paciente_id,
        f"{paciente['nome']} ({mascarar_cpf(paciente['cpf'])})",
        "Exclusão",
        detalhes,
    )

    cursor.execute("DELETE FROM pacientes WHERE id = ?", (paciente_id,))
    conn.commit()
    conn.close()
    return {"mensagem": "Cadastro excluído com sucesso"}


@app.get("/pacientes/{clinica_id}/cpf/{cpf}")
def buscar_paciente_por_cpf(clinica_id: int, cpf: str):
    cpf_limpo = limpar_cpf(cpf)
    if not validar_cpf(cpf_limpo):
        raise HTTPException(status_code=400, detail="CPF inválido. Verifique os dígitos.")

    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT * FROM pacientes WHERE clinica_id = ? AND cpf = ?",
        (clinica_id, cpf_limpo)
    )
    row = cursor.fetchone()
    conn.close()

    if not row:
        return {"encontrado": False}

    return {"encontrado": True, "paciente": formatar_paciente(row)}


@app.get("/pacientes/{clinica_id}")
def listar_pacientes(clinica_id: int, busca: Optional[str] = Query(default=None)):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT p.*, COUNT(c.id) AS total_consultas
        FROM pacientes p
        LEFT JOIN consultas c ON c.paciente_id = p.id
        WHERE p.clinica_id = ?
        GROUP BY p.id
        ORDER BY p.nome ASC
        """,
        (clinica_id,)
    )
    rows = cursor.fetchall()
    conn.close()

    pacientes = []
    termo = normalizar_texto(busca) if busca else ""
    digitos_busca = limpar_cpf(busca) if busca else ""

    for row in rows:
        cpf_real = row["cpf"]
        if termo:
            match_nome = termo in normalizar_texto(row["nome"])
            match_cpf = bool(digitos_busca) and digitos_busca in cpf_real
            if not (match_nome or match_cpf):
                continue

        item = formatar_paciente(row)
        pacientes.append(item)

    return pacientes


@app.get("/pacientes/{paciente_id}/historico")
def historico_paciente(paciente_id: int):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM pacientes WHERE id = ?", (paciente_id,))
    paciente_row = cursor.fetchone()
    if not paciente_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Paciente não encontrado.")

    cursor.execute(
        """
        SELECT * FROM consultas
        WHERE paciente_id = ?
        ORDER BY data_consulta DESC, horario DESC
        """,
        (paciente_id,)
    )
    consultas = [dict(r) for r in cursor.fetchall()]
    conn.close()

    return {
        "paciente": formatar_paciente(paciente_row),
        "consultas": consultas
    }


# ==================== ROTAS DE RECEPÇÃO E CONSULTAS ====================

@app.post("/consultas")
def criar_consulta(dados: ConsultaInput):
    if not dados.data_consulta:
        raise HTTPException(status_code=400, detail="Selecione a data do atendimento.")

    modalidade = dados.modalidade.strip()
    if modalidade not in ("Hora Marcada", "Ordem de Chegada"):
        raise HTTPException(status_code=400, detail="Modalidade de atendimento inválida.")

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        "SELECT id, nome, cpf FROM pacientes WHERE id = ? AND clinica_id = ?",
        (dados.paciente_id, dados.clinica_id)
    )
    paciente = cursor.fetchone()
    if not paciente:
        conn.close()
        raise HTTPException(status_code=404, detail="Paciente não encontrado nesta unidade.")

    cursor.execute(
        """
        SELECT id FROM consultas
        WHERE clinica_id = ? AND paciente_id = ? AND data_consulta = ?
          AND status IN ('Agendada', 'Aguardando Triagem')
        """,
        (dados.clinica_id, dados.paciente_id, dados.data_consulta)
    )
    if cursor.fetchone():
        conn.close()
        raise HTTPException(
            status_code=400,
            detail="Este paciente já possui um agendamento ou check-in ativo nesta data."
        )

    if modalidade == "Hora Marcada":
        if not dados.horario:
            conn.close()
            raise HTTPException(status_code=400, detail="Informe o horário para consulta marcada.")

        cursor.execute(
            """
            SELECT id FROM consultas
            WHERE clinica_id = ? AND data_consulta = ? AND horario = ?
              AND modalidade = 'Hora Marcada'
              AND status IN ('Agendada', 'Aguardando Triagem')
            """,
            (dados.clinica_id, dados.data_consulta, dados.horario)
        )
        if cursor.fetchone():
            conn.close()
            raise HTTPException(
                status_code=400,
                detail=f"O horário {dados.horario} do dia {formatar_data_br(dados.data_consulta)} já está reservado."
            )

        horario_final = dados.horario
        status_inicial = "Agendada"
    else:
        horario_final = dados.horario.strip() or datetime.now().strftime("%H:%M")
        status_inicial = "Aguardando Triagem"

    sintomas_limpos = dados.sintomas.strip()
    prioridade = classificar_prioridade(sintomas_limpos)

    cursor.execute(
        """
        INSERT INTO consultas (
            clinica_id, paciente_id, data_consulta, horario,
            modalidade, sintomas, prioridade, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            dados.clinica_id,
            dados.paciente_id,
            dados.data_consulta,
            horario_final,
            modalidade,
            sintomas_limpos,
            prioridade,
            status_inicial,
        )
    )
    consulta_id = cursor.lastrowid

    registrar_auditoria(
        cursor,
        dados.clinica_id,
        "Agendamento",
        consulta_id,
        f"{paciente['nome']} ({mascarar_cpf(paciente['cpf'])})",
        "Criação",
        [
            f"Data/Hora: {formatar_data_br(dados.data_consulta)} às {horario_final}",
            f"Modalidade: {modalidade} • Status: {status_inicial}",
            f"Prioridade inicial: {prioridade}",
            f"Queixa: {sintomas_limpos}",
        ],
    )

    conn.commit()
    conn.close()

    return {
        "mensagem": "Atendimento registrado",
        "prioridade_calculada": prioridade,
        "status": status_inicial
    }


@app.put("/consultas/{consulta_id}")
def editar_consulta(consulta_id: int, dados: ConsultaUpdateInput):
    if not dados.data_consulta or not dados.horario:
        raise HTTPException(status_code=400, detail="Informe a data e o horário do atendimento.")

    modalidade = dados.modalidade.strip()
    if modalidade not in ("Hora Marcada", "Ordem de Chegada"):
        raise HTTPException(status_code=400, detail="Modalidade inválida.")

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT c.*, p.nome AS paciente_nome, p.cpf AS paciente_cpf
        FROM consultas c
        JOIN pacientes p ON c.paciente_id = p.id
        WHERE c.id = ?
        """,
        (consulta_id,),
    )
    atual = cursor.fetchone()
    if not atual:
        conn.close()
        raise HTTPException(status_code=404, detail="Atendimento não encontrado.")

    if atual["status"] == "Atendida":
        conn.close()
        raise HTTPException(status_code=400, detail="Consultas já atendidas não podem ser editadas.")

    cursor.execute(
        """
        SELECT id FROM consultas
        WHERE clinica_id = ? AND paciente_id = ? AND data_consulta = ?
          AND id != ? AND status IN ('Agendada', 'Aguardando Triagem')
        """,
        (atual["clinica_id"], atual["paciente_id"], dados.data_consulta, consulta_id)
    )
    if cursor.fetchone():
        conn.close()
        raise HTTPException(
            status_code=400,
            detail="O paciente já possui outro atendimento ativo nesta data."
        )

    if modalidade == "Hora Marcada":
        cursor.execute(
            """
            SELECT id FROM consultas
            WHERE clinica_id = ? AND data_consulta = ? AND horario = ?
              AND modalidade = 'Hora Marcada' AND id != ?
              AND status IN ('Agendada', 'Aguardando Triagem')
            """,
            (atual["clinica_id"], dados.data_consulta, dados.horario, consulta_id)
        )
        if cursor.fetchone():
            conn.close()
            raise HTTPException(
                status_code=400,
                detail=f"O horário {dados.horario} já está ocupado nesta data."
            )

    novo_status = atual["status"]
    if atual["status"] == "Agendada" and modalidade == "Ordem de Chegada":
        novo_status = "Aguardando Triagem"

    sintomas_novos = dados.sintomas.strip()
    horario_novo = dados.horario.strip()
    nova_prioridade = classificar_prioridade(sintomas_novos)

    alteracoes: list[str] = []
    if atual["data_consulta"] != dados.data_consulta:
        alteracoes.append(
            f"Data: {formatar_data_br(atual['data_consulta'])} → {formatar_data_br(dados.data_consulta)}"
        )
    if atual["horario"] != horario_novo:
        alteracoes.append(f"Horário: {atual['horario']} → {horario_novo}")
    if atual["modalidade"] != modalidade:
        alteracoes.append(f"Modalidade: {atual['modalidade']} → {modalidade}")
    if atual["status"] != novo_status:
        alteracoes.append(f"Status: {atual['status']} → {novo_status}")
    if atual["sintomas"] != sintomas_novos:
        alteracoes.append(f"Queixa: \"{atual['sintomas']}\" → \"{sintomas_novos}\"")
    if atual["prioridade"] != nova_prioridade:
        alteracoes.append(f"Prioridade: {atual['prioridade']} → {nova_prioridade}")

    cursor.execute(
        """
        UPDATE consultas
        SET data_consulta = ?, horario = ?, modalidade = ?, sintomas = ?, prioridade = ?, status = ?
        WHERE id = ?
        """,
        (
            dados.data_consulta,
            horario_novo,
            modalidade,
            sintomas_novos,
            nova_prioridade,
            novo_status,
            consulta_id,
        )
    )

    if alteracoes:
        registrar_auditoria(
            cursor,
            atual["clinica_id"],
            "Agendamento",
            consulta_id,
            f"{atual['paciente_nome']} ({mascarar_cpf(atual['paciente_cpf'])})",
            "Edição",
            alteracoes,
        )

    conn.commit()
    conn.close()

    return {
        "mensagem": "Atendimento atualizado",
        "prioridade_calculada": nova_prioridade,
        "status": novo_status
    }


@app.delete("/consultas/{consulta_id}")
def excluir_consulta(consulta_id: int):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT c.*, p.nome AS paciente_nome, p.cpf AS paciente_cpf
        FROM consultas c
        JOIN pacientes p ON c.paciente_id = p.id
        WHERE c.id = ?
        """,
        (consulta_id,),
    )
    consulta = cursor.fetchone()
    if not consulta:
        conn.close()
        raise HTTPException(status_code=404, detail="Atendimento não encontrado.")

    registrar_auditoria(
        cursor,
        consulta["clinica_id"],
        "Agendamento",
        consulta_id,
        f"{consulta['paciente_nome']} ({mascarar_cpf(consulta['paciente_cpf'])})",
        "Exclusão",
        [
            "Registro removido definitivamente da agenda/fila",
            f"Data/Hora prevista: {formatar_data_br(consulta['data_consulta'])} às {consulta['horario']}",
            f"Modalidade: {consulta['modalidade']} • Status anterior: {consulta['status']}",
            f"Prioridade: {consulta['prioridade']} • Queixa: {consulta['sintomas']}",
        ],
    )

    cursor.execute("DELETE FROM consultas WHERE id = ?", (consulta_id,))
    conn.commit()
    conn.close()
    return {"mensagem": "Registro excluído da fila"}


@app.get("/consultas/{clinica_id}")
def listar_consultas(clinica_id: int, data_consulta: Optional[str] = Query(default=None)):
    conn = get_connection()
    cursor = conn.cursor()

    query = """
        SELECT
            c.*,
            p.nome AS paciente_nome,
            p.cpf AS paciente_cpf,
            p.data_nascimento,
            p.telefone AS paciente_telefone,
            p.alergias AS paciente_alergias
        FROM consultas c
        JOIN pacientes p ON c.paciente_id = p.id
        WHERE c.clinica_id = ?
    """
    params: list = [clinica_id]

    if data_consulta:
        query += " AND c.data_consulta = ?"
        params.append(data_consulta)

    query += """
        ORDER BY
            CASE c.status
                WHEN 'Aguardando Triagem' THEN 1
                WHEN 'Agendada' THEN 2
                WHEN 'Atendida' THEN 3
                ELSE 4
            END,
            CASE c.prioridade
                WHEN 'Urgente' THEN 1
                WHEN 'Média' THEN 2
                ELSE 3
            END,
            c.data_consulta ASC,
            c.horario ASC
    """

    cursor.execute(query, params)
    rows = cursor.fetchall()
    conn.close()

    resultado = []
    for row in rows:
        item = dict(row)
        item["cpf"] = mascarar_cpf(item["paciente_cpf"])
        item["idade"] = calcular_idade(item.get("data_nascimento", ""))
        del item["paciente_cpf"]
        resultado.append(item)

    return resultado


@app.patch("/consultas/{consulta_id}/status")
def atualizar_status_consulta(consulta_id: int, dados: StatusInput):
    if dados.status not in ("Agendada", "Aguardando Triagem", "Cancelada"):
        raise HTTPException(status_code=400, detail="Status inválido para a recepção.")

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT c.*, p.nome AS paciente_nome, p.cpf AS paciente_cpf
        FROM consultas c
        JOIN pacientes p ON c.paciente_id = p.id
        WHERE c.id = ?
        """,
        (consulta_id,),
    )
    atual = cursor.fetchone()
    if not atual:
        conn.close()
        raise HTTPException(status_code=404, detail="Consulta não encontrada.")

    cursor.execute(
        "UPDATE consultas SET status = ? WHERE id = ?",
        (dados.status, consulta_id)
    )

    if atual["status"] != dados.status:
        registrar_auditoria(
            cursor,
            atual["clinica_id"],
            "Agendamento",
            consulta_id,
            f"{atual['paciente_nome']} ({mascarar_cpf(atual['paciente_cpf'])})",
            "Status",
            [
                f"Status: {atual['status']} → {dados.status}",
                f"Atendimento de {formatar_data_br(atual['data_consulta'])} às {atual['horario']}",
            ],
        )

    conn.commit()
    conn.close()
    return {"mensagem": f"Status atualizado para {dados.status}"}


@app.patch("/consultas/{consulta_id}/atender")
def concluir_atendimento(consulta_id: int, dados: AtendimentoInput):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT c.*, p.nome AS paciente_nome, p.cpf AS paciente_cpf
        FROM consultas c
        JOIN pacientes p ON c.paciente_id = p.id
        WHERE c.id = ?
        """,
        (consulta_id,),
    )
    atual = cursor.fetchone()
    if not atual:
        conn.close()
        raise HTTPException(status_code=404, detail="Consulta não encontrada.")

    obs = dados.observacao_medica.strip()
    cursor.execute(
        "UPDATE consultas SET status = 'Atendida', observacao_medica = ? WHERE id = ?",
        (obs, consulta_id)
    )

    detalhes = [
        f"Status: {atual['status']} → Atendida",
        f"Atendimento de {formatar_data_br(atual['data_consulta'])} às {atual['horario']}",
    ]
    if obs:
        detalhes.append(f"Conduta registrada: {obs}")

    registrar_auditoria(
        cursor,
        atual["clinica_id"],
        "Agendamento",
        consulta_id,
        f"{atual['paciente_nome']} ({mascarar_cpf(atual['paciente_cpf'])})",
        "Status",
        detalhes,
    )

    conn.commit()
    conn.close()
    return {"mensagem": "Atendimento concluído"}


# ==================== ROTA DE AUDITORIA / HISTÓRICO GERAL ====================

@app.get("/auditoria/{clinica_id}")
def listar_auditoria(
    clinica_id: int,
    entidade: Optional[str] = Query(default=None),
    acao: Optional[str] = Query(default=None),
    busca: Optional[str] = Query(default=None),
):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        SELECT * FROM auditoria
        WHERE clinica_id = ?
        ORDER BY id DESC
        """,
        (clinica_id,),
    )
    rows = cursor.fetchall()
    conn.close()

    resumo = {
        "total": len(rows),
        "criacoes": 0,
        "edicoes": 0,
        "status": 0,
        "exclusoes": 0,
    }

    termo = normalizar_texto(busca) if busca else ""
    logs = []

    for row in rows:
        item = dict(row)
        acao_item = item["acao"]
        if acao_item == "Criação":
            resumo["criacoes"] += 1
        elif acao_item == "Edição":
            resumo["edicoes"] += 1
        elif acao_item == "Status":
            resumo["status"] += 1
        elif acao_item == "Exclusão":
            resumo["exclusoes"] += 1

        try:
            detalhes_lista = json.loads(item["detalhes"])
        except (ValueError, TypeError):
            detalhes_lista = [str(item["detalhes"])]

        item["detalhes"] = detalhes_lista

        if entidade and item["entidade"] != entidade:
            continue
        if acao and item["acao"] != acao:
            continue
        if termo:
            texto_completo = normalizar_texto(f"{item['titulo']} {' '.join(detalhes_lista)}")
            if termo not in texto_completo:
                continue

        logs.append(item)

    return {"resumo": resumo, "logs": logs}