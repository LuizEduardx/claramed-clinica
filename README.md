# 🏥 Claramed — Gestão e Triagem Clínica Multi-Unidade

Sistema web full stack para gestão de fluxo ambulatorial, projetado para integrar recepção, cadastro único de pacientes, triagem automatizada por sintomas e trilha de auditoria clínica com foco em segurança de dados (LGPD).

---

## ✨ Funcionalidades Implementadas

### 1. Recepção & Agenda Inteligente
* **Identificação rápida por CPF:** Busca automática no balcão para evitar cadastros duplicados. Caso o CPF não exista na unidade, um modal de **Cadastro Expresso** permite registrar o paciente e vinculá-lo ao atendimento sem sair da tela.
* **Modalidades de atendimento:**
  * **Hora Marcada:** Valida disponibilidade na data e unidade, bloqueando choques de horário e liberando a vaga automaticamente em caso de cancelamento.
  * **Ordem de Chegada (Encaixe):** Registra o horário exato do check-in e encaminha o paciente diretamente para a fila de triagem sem travar a grade agendada.
* **Controle de fluxo:** Filtro diário de agenda, confirmação de chegada (`Agendada` → `Aguardando Triagem`), conclusão médica com registro de conduta, edição e exclusão de registros.

### 2. Cadastro de Pacientes & Histórico Clínico
* **Modelagem relacional (`1:N`):** Ficha única por CPF dentro de cada unidade (`UNIQUE(clinica_id, cpf)`), vinculada a todo o histórico de passagens do paciente.
* **Alertas assistenciais:** Cálculo automático de idade a partir da data de nascimento e destaque visual para **alergias registradas** tanto na recepção quanto na fila de atendimento.
* **Integridade de prontuário:** Bloqueio de exclusão definitiva para pacientes que já possuam atendimentos vinculados no histórico.

### 3. Classificação Automática de Risco
* Normalização textual (remoção de acentos e padronização) no back-end para classificar automaticamente a queixa inicial em **Urgente**, **Média** ou **Baixa**, ordenando a fila de atendimento por etapa do fluxo, gravidade clínica e ordem cronológica.

### 4. Trilha de Auditoria (Audit Log)
* Registro imutável de todas as operações críticas realizadas na clínica (**Criação**, **Edição**, **Mudança de Status** e **Exclusão**).
* Comparação automática **Antes → Depois** em alterações cadastrais e de agendamento, preservando o rastro mesmo quando um registro é excluído da agenda.

### 5. Segurança, Multi-Unidade e LGPD
* **Isolamento Multi-Unidade (`clinica_id`):** Separação completa de pacientes, agendas e logs por unidade clínica.
* **Proteção de dados sensíveis:** Validação matemática dos dígitos verificadores do CPF e **mascaramento parcial** (`***.456.789-**`) em todas as respostas da API e telas operacionais.

---

## 🛠️ Tecnologias Utilizadas

* **Back-end:** Python 3, FastAPI, Pydantic, Uvicorn
* **Banco de Dados:** SQLite3 com integridade referencial (`PRAGMA foreign_keys = ON`)
* **Front-end:** TypeScript, HTML5, Tailwind CSS, Vite

---

## 📁 Estrutura do Projeto

```text
claramed-clinica/
├── backend/
│   ├── database.py      # Conexão SQLite e criação das tabelas relacionais
│   └── main.py          # API REST, regras de negócio, triagem e auditoria
├── frontend/
│   ├── index.html       # Interface responsiva (Recepção, Pacientes, Auditoria e Modais)
│   └── src/
│       └── main.ts      # Lógica de estado, máscaras, filtros e consumo da API
├── .gitignore
└── README.md