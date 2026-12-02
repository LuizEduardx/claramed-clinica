type Prioridade = "Urgente" | "Média" | "Baixa";
type StatusConsulta = "Agendada" | "Aguardando Triagem" | "Atendida" | "Cancelada";
type AcaoAuditoria = "Criação" | "Edição" | "Status" | "Exclusão";

interface Paciente {
  id: number;
  clinica_id: number;
  nome: string;
  cpf_mascarado: string;
  data_nascimento: string;
  idade: number | null;
  telefone: string;
  alergias: string;
  total_consultas?: number;
}

interface Consulta {
  id: number;
  clinica_id: number;
  paciente_id: number;
  paciente_nome: string;
  cpf: string;
  idade: number | null;
  paciente_alergias: string;
  data_consulta: string;
  horario: string;
  modalidade: "Hora Marcada" | "Ordem de Chegada";
  sintomas: string;
  prioridade: Prioridade;
  status: StatusConsulta;
  observacao_medica: string;
}

interface LogAuditoria {
  id: number;
  clinica_id: number;
  entidade: "Paciente" | "Agendamento";
  entidade_id: number;
  titulo: string;
  acao: AcaoAuditoria;
  detalhes: string[];
  criado_em: string;
}

interface RespostaAuditoria {
  resumo: {
    total: number;
    criacoes: number;
    edicoes: number;
    status: number;
    exclusoes: number;
  };
  logs: LogAuditoria[];
}

const API_URL = "http://127.0.0.1:8000";

let pacienteSelecionado: Paciente | null = null;
let consultasEmTela: Consulta[] = [];
let pacientesEmTela: Paciente[] = [];

// Elementos globais e abas
const clinicaSelect = document.getElementById("clinica-select") as HTMLSelectElement;
const tabRecepcao = document.getElementById("tab-recepcao") as HTMLButtonElement;
const tabPacientes = document.getElementById("tab-pacientes") as HTMLButtonElement;
const tabAuditoria = document.getElementById("tab-auditoria") as HTMLButtonElement;
const viewRecepcao = document.getElementById("view-recepcao") as HTMLElement;
const viewPacientes = document.getElementById("view-pacientes") as HTMLElement;
const viewAuditoria = document.getElementById("view-auditoria") as HTMLElement;

// Elementos da Recepção
const buscaCpfInput = document.getElementById("busca-cpf") as HTMLInputElement;
const btnBuscarCpf = document.getElementById("btn-buscar-cpf") as HTMLButtonElement;
const cardSelecionado = document.getElementById("card-paciente-selecionado") as HTMLDivElement;
const selNome = document.getElementById("sel-nome") as HTMLParagraphElement;
const selDetalhes = document.getElementById("sel-detalhes") as HTMLParagraphElement;
const selAlergias = document.getElementById("sel-alergias") as HTMLParagraphElement;
const btnTrocarPaciente = document.getElementById("btn-trocar-paciente") as HTMLButtonElement;
const alertaNaoEncontrado = document.getElementById("alerta-nao-encontrado") as HTMLDivElement;
const btnAbrirModalCadastro = document.getElementById("btn-abrir-modal-cadastro") as HTMLButtonElement;

const formConsulta = document.getElementById("form-consulta") as HTMLFormElement;
const dataConsultaInput = document.getElementById("data_consulta") as HTMLInputElement;
const horarioInput = document.getElementById("horario") as HTMLInputElement;
const labelHorario = document.getElementById("label-horario") as HTMLLabelElement;
const btnSubmitConsulta = document.getElementById("btn-submit-consulta") as HTMLButtonElement;
const feedbackEl = document.getElementById("feedback") as HTMLDivElement;

const filtroDataInput = document.getElementById("filtro-data") as HTMLInputElement;
const btnHoje = document.getElementById("btn-hoje") as HTMLButtonElement;
const listaConsultasEl = document.getElementById("lista-consultas") as HTMLDivElement;
const contadorFilaEl = document.getElementById("contador-fila") as HTMLSpanElement;

// Elementos da Tela de Pacientes
const formPacienteTela = document.getElementById("form-paciente-tela") as HTMLFormElement;
const cadCpfInput = document.getElementById("cad-cpf") as HTMLInputElement;
const feedbackPacienteEl = document.getElementById("feedback-paciente") as HTMLDivElement;
const feedbackDiretorioEl = document.getElementById("feedback-diretorio") as HTMLDivElement;
const buscaDiretorioInput = document.getElementById("busca-diretorio") as HTMLInputElement;
const listaPacientesEl = document.getElementById("lista-pacientes") as HTMLDivElement;

// Elementos da Tela de Auditoria
const audBuscaInput = document.getElementById("aud-busca") as HTMLInputElement;
const audFiltroEntidade = document.getElementById("aud-filtro-entidade") as HTMLSelectElement;
const audFiltroAcao = document.getElementById("aud-filtro-acao") as HTMLSelectElement;
const btnAtualizarAuditoria = document.getElementById("btn-atualizar-auditoria") as HTMLButtonElement;
const listaAuditoriaEl = document.getElementById("lista-auditoria") as HTMLDivElement;

// Modais
const modalCadastro = document.getElementById("modal-cadastro") as HTMLDivElement;
const formPacienteModal = document.getElementById("form-paciente-modal") as HTMLFormElement;
const modalCpfInput = document.getElementById("modal-cpf") as HTMLInputElement;
const feedbackModalEl = document.getElementById("feedback-modal") as HTMLDivElement;

const modalEditarConsulta = document.getElementById("modal-editar-consulta") as HTMLDivElement;
const formEditarConsulta = document.getElementById("form-editar-consulta") as HTMLFormElement;
const feedbackEditConsEl = document.getElementById("feedback-edit-cons") as HTMLDivElement;

const modalEditarPaciente = document.getElementById("modal-editar-paciente") as HTMLDivElement;
const formEditarPaciente = document.getElementById("form-editar-paciente") as HTMLFormElement;
const editPacCpfInput = document.getElementById("edit-pac-cpf") as HTMLInputElement;
const feedbackEditPacEl = document.getElementById("feedback-edit-pac") as HTMLDivElement;

const modalHistorico = document.getElementById("modal-historico") as HTMLDivElement;
const histTitulo = document.getElementById("hist-titulo") as HTMLHeadingElement;
const histSubtitulo = document.getElementById("hist-subtitulo") as HTMLParagraphElement;
const histConteudo = document.getElementById("hist-conteudo") as HTMLDivElement;

// ==================== UTILITÁRIOS ====================

function hojeISO(): string {
  const agora = new Date();
  const offset = agora.getTimezoneOffset();
  const local = new Date(agora.getTime() - offset * 60000);
  return local.toISOString().split("T")[0];
}

function horaAtualHHMM(): string {
  const agora = new Date();
  return `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`;
}

function formatarDataBR(iso: string): string {
  if (!iso || !iso.includes("-")) return iso;
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

function formatarDataHoraBR(timestamp: string): string {
  if (!timestamp || !timestamp.includes(" ")) return timestamp;
  const [dataIso, hora] = timestamp.split(" ");
  return `${formatarDataBR(dataIso)} às ${hora}`;
}

function aplicarMascaraCpf(input: HTMLInputElement): void {
  input.addEventListener("input", () => {
    let v = input.value.replace(/\D/g, "").slice(0, 11);
    v = v.replace(/(\d{3})(\d)/, "$1.$2");
    v = v.replace(/(\d{3})(\d)/, "$1.$2");
    v = v.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    input.value = v;
  });
}

[buscaCpfInput, cadCpfInput, modalCpfInput, editPacCpfInput].forEach(aplicarMascaraCpf);

function mostrarFeedback(el: HTMLDivElement, mensagem: string, erro = false): void {
  el.className = erro
    ? "mt-3 p-3 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30"
    : "mt-3 p-3 rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30";
  el.textContent = mensagem;
  el.classList.remove("hidden");
}

function badgePrioridade(prioridade: Prioridade): string {
  if (prioridade === "Urgente") return "bg-rose-500/15 text-rose-400 border-rose-500/30";
  if (prioridade === "Média") return "bg-amber-500/15 text-amber-400 border-amber-500/30";
  return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
}

function badgeStatus(status: StatusConsulta): string {
  if (status === "Aguardando Triagem") return "bg-sky-500/15 text-sky-300 border-sky-500/30";
  if (status === "Agendada") return "bg-slate-800 text-slate-300 border-slate-700";
  if (status === "Atendida") return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  return "bg-rose-950/50 text-rose-400 border-rose-900/60";
}

function estiloAuditoria(acao: AcaoAuditoria): { badge: string; ponto: string; borda: string } {
  if (acao === "Criação") {
    return {
      badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
      ponto: "bg-emerald-400 ring-emerald-500/20",
      borda: "border-slate-800 hover:border-emerald-900/70",
    };
  }
  if (acao === "Edição") {
    return {
      badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      ponto: "bg-amber-400 ring-amber-500/20",
      borda: "border-slate-800 hover:border-amber-900/70",
    };
  }
  if (acao === "Status") {
    return {
      badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
      ponto: "bg-sky-400 ring-sky-500/20",
      borda: "border-slate-800 hover:border-sky-900/70",
    };
  }
  return {
    badge: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    ponto: "bg-rose-400 ring-rose-500/20",
    borda: "border-slate-800 hover:border-rose-900/70",
  };
}

// ==================== NAVEGAÇÃO ENTRE TELAS ====================

function ativarAba(aba: "recepcao" | "pacientes" | "auditoria"): void {
  const classeAtiva = "px-4 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 transition cursor-pointer";
  const classeInativa = "px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-slate-100 transition cursor-pointer";

  viewRecepcao.classList.toggle("hidden", aba !== "recepcao");
  viewPacientes.classList.toggle("hidden", aba !== "pacientes");
  viewAuditoria.classList.toggle("hidden", aba !== "auditoria");

  tabRecepcao.className = aba === "recepcao" ? classeAtiva : classeInativa;
  tabPacientes.className = aba === "pacientes" ? classeAtiva : classeInativa;
  tabAuditoria.className = aba === "auditoria" ? classeAtiva : classeInativa;

  if (aba === "recepcao") carregarConsultas();
  if (aba === "pacientes") {
    feedbackDiretorioEl.classList.add("hidden");
    carregarPacientes();
  }
  if (aba === "auditoria") carregarAuditoria();
}

tabRecepcao.addEventListener("click", () => ativarAba("recepcao"));
tabPacientes.addEventListener("click", () => ativarAba("pacientes"));
tabAuditoria.addEventListener("click", () => ativarAba("auditoria"));

// ==================== SELEÇÃO E BUSCA DE PACIENTE NA RECEPÇÃO ====================

function definirPacienteSelecionado(paciente: Paciente | null): void {
  pacienteSelecionado = paciente;
  alertaNaoEncontrado.classList.add("hidden");

  if (!paciente) {
    cardSelecionado.classList.add("hidden");
    return;
  }

  selNome.textContent = paciente.nome;
  const infoIdade = paciente.idade !== null ? `${paciente.idade} anos` : "Idade não inf.";
  const infoTel = paciente.telefone ? ` • ${paciente.telefone}` : "";
  selDetalhes.textContent = `${paciente.cpf_mascarado} • ${infoIdade}${infoTel}`;

  if (paciente.alergias) {
    selAlergias.textContent = `⚠ Alergias: ${paciente.alergias}`;
    selAlergias.classList.remove("hidden");
  } else {
    selAlergias.classList.add("hidden");
  }

  cardSelecionado.classList.remove("hidden");
}

async function buscarPacientePorCpf(): Promise<void> {
  const digitos = buscaCpfInput.value.replace(/\D/g, "");
  if (digitos.length !== 11) {
    mostrarFeedback(feedbackEl, "Digite os 11 números do CPF para buscar.", true);
    return;
  }

  feedbackEl.classList.add("hidden");
  const clinicaId = Number(clinicaSelect.value);

  const res = await fetch(`${API_URL}/pacientes/${clinicaId}/cpf/${digitos}`);
  const data = await res.json();

  if (!res.ok) {
    definirPacienteSelecionado(null);
    mostrarFeedback(feedbackEl, data.detail || "CPF inválido.", true);
    return;
  }

  if (data.encontrado) {
    definirPacienteSelecionado(data.paciente);
  } else {
    definirPacienteSelecionado(null);
    alertaNaoEncontrado.classList.remove("hidden");
  }
}

btnBuscarCpf.addEventListener("click", buscarPacientePorCpf);

buscaCpfInput.addEventListener("input", () => {
  const digitos = buscaCpfInput.value.replace(/\D/g, "");
  if (digitos.length === 11) {
    buscarPacientePorCpf();
  } else {
    alertaNaoEncontrado.classList.add("hidden");
    if (pacienteSelecionado) definirPacienteSelecionado(null);
  }
});

btnTrocarPaciente.addEventListener("click", () => {
  buscaCpfInput.value = "";
  definirPacienteSelecionado(null);
  buscaCpfInput.focus();
});

// ==================== MODAL DE CADASTRO RÁPIDO ====================

btnAbrirModalCadastro.addEventListener("click", () => {
  modalCpfInput.value = buscaCpfInput.value;
  feedbackModalEl.classList.add("hidden");
  modalCadastro.classList.remove("hidden");
  (document.getElementById("modal-nome") as HTMLInputElement).focus();
});

function fecharModalCadastro(): void {
  modalCadastro.classList.add("hidden");
  formPacienteModal.reset();
}

document.getElementById("btn-fechar-modal-cadastro")?.addEventListener("click", fecharModalCadastro);
document.getElementById("btn-cancelar-modal")?.addEventListener("click", fecharModalCadastro);

formPacienteModal.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    clinica_id: Number(clinicaSelect.value),
    nome: (document.getElementById("modal-nome") as HTMLInputElement).value,
    cpf: modalCpfInput.value,
    data_nascimento: (document.getElementById("modal-nascimento") as HTMLInputElement).value,
    telefone: (document.getElementById("modal-telefone") as HTMLInputElement).value,
    alergias: (document.getElementById("modal-alergias") as HTMLInputElement).value,
  };

  const res = await fetch(`${API_URL}/pacientes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    feedbackModalEl.textContent = data.detail || "Erro ao cadastrar paciente.";
    feedbackModalEl.classList.remove("hidden");
    return;
  }

  fecharModalCadastro();
  definirPacienteSelecionado(data.paciente);
  mostrarFeedback(feedbackEl, `Paciente ${data.paciente.nome} cadastrado e vinculado!`);
});

// ==================== MODALIDADE DE ENTRADA ====================

document.querySelectorAll<HTMLInputElement>('input[name="modalidade"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    if (radio.value === "Ordem de Chegada" && radio.checked) {
      dataConsultaInput.value = hojeISO();
      horarioInput.value = horaAtualHHMM();
      labelHorario.textContent = "Horário de Chegada";
      btnSubmitConsulta.textContent = "Dar Entrada (Aguardando Triagem)";
    } else if (radio.checked) {
      labelHorario.textContent = "Horário Marcado";
      btnSubmitConsulta.textContent = "Confirmar Agendamento";
    }
  });
});

// ==================== AGENDA E FILA DA RECEPÇÃO ====================

async function carregarConsultas(): Promise<void> {
  const clinicaId = Number(clinicaSelect.value);
  const dataFiltro = filtroDataInput.value;
  const query = dataFiltro ? `?data_consulta=${dataFiltro}` : "";

  try {
    const res = await fetch(`${API_URL}/consultas/${clinicaId}${query}`);
    consultasEmTela = await res.json();

    contadorFilaEl.textContent = `${consultasEmTela.length} registro(s)`;

    if (consultasEmTela.length === 0) {
      listaConsultasEl.innerHTML = `
        <div class="border border-dashed border-slate-800 rounded-2xl p-10 text-center text-slate-500 text-sm">
          Nenhum atendimento registrado para ${formatarDataBR(dataFiltro) || "esta unidade"}.
        </div>`;
      return;
    }

    listaConsultasEl.innerHTML = consultasEmTela
      .map((c) => {
        const finalizada = c.status === "Atendida" || c.status === "Cancelada";
        const editavel = c.status === "Agendada" || c.status === "Aguardando Triagem";
        return `
        <div class="bg-slate-900 border ${finalizada ? "border-slate-800/60 opacity-75" : "border-slate-800"} rounded-xl p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-mono bg-slate-800 px-2 py-0.5 rounded text-slate-200">${c.horario}</span>
              <span class="text-[11px] font-medium px-2 py-0.5 rounded border ${badgeStatus(c.status)}">${c.status}</span>
              <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgePrioridade(c.prioridade)}">
                ${c.prioridade}
              </span>
              <span class="text-[11px] text-slate-400">• ${c.modalidade}</span>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-0.5">
              <h3 class="font-semibold text-sm ${c.status === "Cancelada" ? "line-through text-slate-500" : "text-slate-100"}">
                ${c.paciente_nome}
              </h3>
              <span class="text-[11px] font-mono text-slate-500">${c.cpf}</span>
              ${c.idade !== null ? `<span class="text-[11px] text-slate-400">(${c.idade} anos)</span>` : ""}
              ${
                c.paciente_alergias
                  ? `<span class="text-[11px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded">
                      ⚠ Alergia: ${c.paciente_alergias}
                     </span>`
                  : ""
              }
            </div>

            <p class="text-xs text-slate-400">${c.sintomas}</p>

            ${
              c.status === "Atendida" && c.observacao_medica
                ? `<p class="text-xs text-emerald-300/90 bg-emerald-950/40 border border-emerald-900/60 rounded-md px-2.5 py-1.5 mt-1">
                    <strong>Conduta:</strong> ${c.observacao_medica}
                   </p>`
                : ""
            }
          </div>

          <div class="flex sm:flex-col items-end gap-1.5 shrink-0">
            ${
              c.status === "Agendada"
                ? `<button data-id="${c.id}" class="btn-chegada bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold px-3 py-1.5 rounded-lg transition cursor-pointer">
                    Confirmar Chegada
                   </button>`
                : ""
            }
            ${
              c.status === "Aguardando Triagem"
                ? `<button data-id="${c.id}" class="btn-atender bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold px-3 py-1.5 rounded-lg transition cursor-pointer">
                    Concluir Consulta
                   </button>`
                : ""
            }

            <div class="flex items-center gap-2 pt-0.5">
              ${
                editavel
                  ? `<button data-id="${c.id}" class="btn-editar-consulta text-[11px] text-sky-400 hover:text-sky-300 px-1.5 py-0.5 transition cursor-pointer">
                      Editar
                     </button>`
                  : ""
              }
              ${
                editavel
                  ? `<button data-id="${c.id}" class="btn-cancelar text-[11px] text-amber-400/80 hover:text-amber-300 px-1.5 py-0.5 transition cursor-pointer">
                      Cancelar
                     </button>`
                  : ""
              }
              <button data-id="${c.id}" class="btn-excluir-consulta text-[11px] text-slate-500 hover:text-rose-400 px-1.5 py-0.5 transition cursor-pointer">
                Excluir
              </button>
            </div>
          </div>
        </div>`;
      })
      .join("");

    document.querySelectorAll<HTMLButtonElement>(".btn-chegada").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await fetch(`${API_URL}/consultas/${btn.dataset.id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "Aguardando Triagem" }),
        });
        carregarConsultas();
      });
    });

    document.querySelectorAll<HTMLButtonElement>(".btn-editar-consulta").forEach((btn) => {
      btn.addEventListener("click", () => {
        const consulta = consultasEmTela.find((item) => item.id === Number(btn.dataset.id));
        if (!consulta) return;
        abrirModalEditarConsulta(consulta);
      });
    });

    document.querySelectorAll<HTMLButtonElement>(".btn-cancelar").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Deseja cancelar este agendamento e liberar o horário?")) return;
        await fetch(`${API_URL}/consultas/${btn.dataset.id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "Cancelada" }),
        });
        carregarConsultas();
      });
    });

    document.querySelectorAll<HTMLButtonElement>(".btn-excluir-consulta").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Excluir definitivamente este registro da agenda/fila? A ação ficará salva na Auditoria.")) return;
        const res = await fetch(`${API_URL}/consultas/${btn.dataset.id}`, {
          method: "DELETE",
        });
        if (res.ok) {
          mostrarFeedback(feedbackEl, "Registro excluído e registrado na Auditoria.");
          carregarConsultas();
        }
      });
    });

    document.querySelectorAll<HTMLButtonElement>(".btn-atender").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const observacao = window.prompt("Registre a conduta ou observação médica do atendimento:");
        if (observacao === null) return;

        await fetch(`${API_URL}/consultas/${btn.dataset.id}/atender`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ observacao_medica: observacao }),
        });
        carregarConsultas();
      });
    });
  } catch {
    listaConsultasEl.innerHTML = `
      <div class="bg-rose-950/40 border border-rose-800 rounded-xl p-4 text-xs text-rose-300">
        Erro ao conectar com o back-end. Verifique se o Uvicorn está rodando na porta 8000.
      </div>`;
  }
}

// ==================== MODAL EDITAR CONSULTA ====================

function abrirModalEditarConsulta(c: Consulta): void {
  (document.getElementById("edit-cons-id") as HTMLInputElement).value = String(c.id);
  (document.getElementById("edit-cons-subtitulo") as HTMLParagraphElement).textContent = `${c.paciente_nome} (${c.cpf})`;
  (document.getElementById("edit-cons-data") as HTMLInputElement).value = c.data_consulta;
  (document.getElementById("edit-cons-horario") as HTMLInputElement).value = c.horario;
  (document.getElementById("edit-cons-sintomas") as HTMLTextAreaElement).value = c.sintomas;

  document.querySelectorAll<HTMLInputElement>('input[name="edit-modalidade"]').forEach((r) => {
    r.checked = r.value === c.modalidade;
  });

  feedbackEditConsEl.classList.add("hidden");
  modalEditarConsulta.classList.remove("hidden");
}

function fecharModalEditarConsulta(): void {
  modalEditarConsulta.classList.add("hidden");
}

document.getElementById("btn-fechar-edit-cons")?.addEventListener("click", fecharModalEditarConsulta);
document.getElementById("btn-cancelar-edit-cons")?.addEventListener("click", fecharModalEditarConsulta);

formEditarConsulta.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = (document.getElementById("edit-cons-id") as HTMLInputElement).value;
  const modalidade = (document.querySelector('input[name="edit-modalidade"]:checked') as HTMLInputElement).value;

  const payload = {
    data_consulta: (document.getElementById("edit-cons-data") as HTMLInputElement).value,
    horario: (document.getElementById("edit-cons-horario") as HTMLInputElement).value,
    modalidade,
    sintomas: (document.getElementById("edit-cons-sintomas") as HTMLTextAreaElement).value,
  };

  const res = await fetch(`${API_URL}/consultas/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    feedbackEditConsEl.textContent = data.detail || "Não foi possível salvar as alterações.";
    feedbackEditConsEl.classList.remove("hidden");
    return;
  }

  fecharModalEditarConsulta();
  filtroDataInput.value = payload.data_consulta;
  mostrarFeedback(feedbackEl, `Atendimento atualizado! Prioridade: ${data.prioridade_calculada}.`);
  carregarConsultas();
});

formConsulta.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!pacienteSelecionado) {
    mostrarFeedback(feedbackEl, "Busque ou cadastre o paciente pelo CPF antes de continuar.", true);
    buscaCpfInput.focus();
    return;
  }

  const modalidade = (document.querySelector('input[name="modalidade"]:checked') as HTMLInputElement).value;
  const payload = {
    clinica_id: Number(clinicaSelect.value),
    paciente_id: pacienteSelecionado.id,
    data_consulta: dataConsultaInput.value,
    horario: horarioInput.value,
    modalidade,
    sintomas: (document.getElementById("sintomas") as HTMLTextAreaElement).value,
  };

  const res = await fetch(`${API_URL}/consultas`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    mostrarFeedback(feedbackEl, data.detail || "Não foi possível registrar o atendimento.", true);
    return;
  }

  mostrarFeedback(
    feedbackEl,
    `${data.mensagem}! Status: ${data.status} • Prioridade: ${data.prioridade_calculada}.`
  );

  filtroDataInput.value = payload.data_consulta;
  (document.getElementById("sintomas") as HTMLTextAreaElement).value = "";
  buscaCpfInput.value = "";
  definirPacienteSelecionado(null);
  carregarConsultas();
});

filtroDataInput.addEventListener("change", carregarConsultas);
btnHoje.addEventListener("click", () => {
  filtroDataInput.value = hojeISO();
  carregarConsultas();
});

// ==================== TELA DE PACIENTES & HISTÓRICO ====================

async function carregarPacientes(): Promise<void> {
  const clinicaId = Number(clinicaSelect.value);
  const busca = buscaDiretorioInput.value.trim();
  const query = busca ? `?busca=${encodeURIComponent(busca)}` : "";

  const res = await fetch(`${API_URL}/pacientes/${clinicaId}${query}`);
  pacientesEmTela = await res.json();

  if (pacientesEmTela.length === 0) {
    listaPacientesEl.innerHTML = `
      <div class="border border-dashed border-slate-800 rounded-2xl p-10 text-center text-slate-500 text-sm">
        Nenhum paciente encontrado nesta unidade.
      </div>`;
    return;
  }

  listaPacientesEl.innerHTML = pacientesEmTela
    .map((p) => {
      const idadeTxt = p.idade !== null ? `${p.idade} anos` : "Nascimento não inf.";
      return `
      <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-semibold text-sm text-slate-100">${p.nome}</h3>
            <span class="text-[11px] font-mono text-slate-500">${p.cpf_mascarado}</span>
            <span class="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
              ${p.total_consultas ?? 0} consulta(s)
            </span>
          </div>
          <p class="text-xs text-slate-400">
            ${idadeTxt}${p.telefone ? ` • ${p.telefone}` : ""}
          </p>
          ${
            p.alergias
              ? `<p class="text-[11px] text-amber-300">⚠ Alergias: ${p.alergias}</p>`
              : ""
          }
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button data-id="${p.id}" class="btn-historico bg-slate-800 hover:bg-sky-500 hover:text-slate-950 text-slate-200 text-xs font-semibold px-3 py-1.5 rounded-lg transition cursor-pointer">
            Histórico
          </button>
          <button data-id="${p.id}" class="btn-editar-paciente bg-slate-800 hover:bg-slate-700 text-sky-400 text-xs font-semibold px-3 py-1.5 rounded-lg transition cursor-pointer">
            Editar
          </button>
          <button data-id="${p.id}" class="btn-excluir-paciente bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 text-xs font-semibold px-2.5 py-1.5 rounded-lg transition cursor-pointer">
            Excluir
          </button>
        </div>
      </div>`;
    })
    .join("");

  document.querySelectorAll<HTMLButtonElement>(".btn-historico").forEach((btn) => {
    btn.addEventListener("click", () => abrirHistoricoPaciente(Number(btn.dataset.id)));
  });

  document.querySelectorAll<HTMLButtonElement>(".btn-editar-paciente").forEach((btn) => {
    btn.addEventListener("click", () => {
      const paciente = pacientesEmTela.find((item) => item.id === Number(btn.dataset.id));
      if (!paciente) return;
      abrirModalEditarPaciente(paciente);
    });
  });

  document.querySelectorAll<HTMLButtonElement>(".btn-excluir-paciente").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const paciente = pacientesEmTela.find((item) => item.id === Number(btn.dataset.id));
      if (!paciente) return;
      if (!window.confirm(`Deseja excluir permanentemente o cadastro de ${paciente.nome}? A ação ficará registrada na Auditoria.`)) return;

      const res = await fetch(`${API_URL}/pacientes/${paciente.id}`, {
        method: "DELETE",
      });
      const data = await res.json();

      if (!res.ok) {
        mostrarFeedback(feedbackDiretorioEl, data.detail || "Não foi possível excluir o paciente.", true);
        return;
      }

      mostrarFeedback(feedbackDiretorioEl, "Cadastro excluído e registrado na Auditoria.");
      carregarPacientes();
    });
  });
}

// ==================== MODAL EDITAR PACIENTE ====================

function abrirModalEditarPaciente(p: Paciente): void {
  (document.getElementById("edit-pac-id") as HTMLInputElement).value = String(p.id);
  (document.getElementById("edit-pac-nome") as HTMLInputElement).value = p.nome;
  editPacCpfInput.value = "";
  editPacCpfInput.placeholder = p.cpf_mascarado;
  (document.getElementById("edit-pac-nascimento") as HTMLInputElement).value = p.data_nascimento || "";
  (document.getElementById("edit-pac-telefone") as HTMLInputElement).value = p.telefone || "";
  (document.getElementById("edit-pac-alergias") as HTMLInputElement).value = p.alergias || "";

  feedbackEditPacEl.classList.add("hidden");
  modalEditarPaciente.classList.remove("hidden");
}

function fecharModalEditarPaciente(): void {
  modalEditarPaciente.classList.add("hidden");
}

document.getElementById("btn-fechar-edit-pac")?.addEventListener("click", fecharModalEditarPaciente);
document.getElementById("btn-cancelar-edit-pac")?.addEventListener("click", fecharModalEditarPaciente);

formEditarPaciente.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = (document.getElementById("edit-pac-id") as HTMLInputElement).value;
  const payload = {
    nome: (document.getElementById("edit-pac-nome") as HTMLInputElement).value,
    cpf: editPacCpfInput.value,
    data_nascimento: (document.getElementById("edit-pac-nascimento") as HTMLInputElement).value,
    telefone: (document.getElementById("edit-pac-telefone") as HTMLInputElement).value,
    alergias: (document.getElementById("edit-pac-alergias") as HTMLInputElement).value,
  };

  const res = await fetch(`${API_URL}/pacientes/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    feedbackEditPacEl.textContent = data.detail || "Erro ao atualizar paciente.";
    feedbackEditPacEl.classList.remove("hidden");
    return;
  }

  fecharModalEditarPaciente();
  mostrarFeedback(feedbackDiretorioEl, `Ficha de ${data.paciente.nome} atualizada!`);
  carregarPacientes();
});

formPacienteTela.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    clinica_id: Number(clinicaSelect.value),
    nome: (document.getElementById("cad-nome") as HTMLInputElement).value,
    cpf: cadCpfInput.value,
    data_nascimento: (document.getElementById("cad-nascimento") as HTMLInputElement).value,
    telefone: (document.getElementById("cad-telefone") as HTMLInputElement).value,
    alergias: (document.getElementById("cad-alergias") as HTMLInputElement).value,
  };

  const res = await fetch(`${API_URL}/pacientes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    mostrarFeedback(feedbackPacienteEl, data.detail || "Não foi possível cadastrar.", true);
    return;
  }

  mostrarFeedback(feedbackPacienteEl, `Paciente ${data.paciente.nome} salvo com sucesso!`);
  formPacienteTela.reset();
  carregarPacientes();
});

buscaDiretorioInput.addEventListener("input", carregarPacientes);

async function abrirHistoricoPaciente(pacienteId: number): Promise<void> {
  const res = await fetch(`${API_URL}/pacientes/${pacienteId}/historico`);
  if (!res.ok) return;

  const data: { paciente: Paciente; consultas: Consulta[] } = await res.json();
  histTitulo.textContent = data.paciente.nome;
  histSubtitulo.textContent = `${data.paciente.cpf_mascarado} • ${data.consultas.length} passagem(ns) registrada(s)`;

  if (data.consultas.length === 0) {
    histConteudo.innerHTML = `<p class="text-xs text-slate-400 py-6 text-center">Este paciente ainda não possui consultas registradas.</p>`;
  } else {
    histConteudo.innerHTML = data.consultas
      .map(
        (c) => `
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-mono text-slate-300">${formatarDataBR(c.data_consulta)} às ${c.horario}</span>
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] px-2 py-0.5 rounded border ${badgeStatus(c.status)}">${c.status}</span>
              <span class="text-[11px] px-2 py-0.5 rounded-full border ${badgePrioridade(c.prioridade)}">${c.prioridade}</span>
            </div>
          </div>
          <p class="text-xs text-slate-300"><strong>Queixa:</strong> ${c.sintomas}</p>
          ${
            c.observacao_medica
              ? `<p class="text-xs text-emerald-300"><strong>Conduta médica:</strong> ${c.observacao_medica}</p>`
              : ""
          }
        </div>`
      )
      .join("");
  }

  modalHistorico.classList.remove("hidden");
}

document.getElementById("btn-fechar-historico")?.addEventListener("click", () => {
  modalHistorico.classList.add("hidden");
});

// ==================== TELA 3: AUDITORIA & LOGS ====================

async function carregarAuditoria(): Promise<void> {
  const clinicaId = Number(clinicaSelect.value);
  const params = new URLSearchParams();

  if (audFiltroEntidade.value) params.set("entidade", audFiltroEntidade.value);
  if (audFiltroAcao.value) params.set("acao", audFiltroAcao.value);
  if (audBuscaInput.value.trim()) params.set("busca", audBuscaInput.value.trim());

  const query = params.toString() ? `?${params.toString()}` : "";

  try {
    const res = await fetch(`${API_URL}/auditoria/${clinicaId}${query}`);
    const data: RespostaAuditoria = await res.json();

    (document.getElementById("aud-stat-total") as HTMLElement).textContent = String(data.resumo.total);
    (document.getElementById("aud-stat-criacoes") as HTMLElement).textContent = String(data.resumo.criacoes);
    (document.getElementById("aud-stat-edicoes") as HTMLElement).textContent = String(data.resumo.edicoes);
    (document.getElementById("aud-stat-exclusoes") as HTMLElement).textContent = String(data.resumo.exclusoes);

    if (data.logs.length === 0) {
      listaAuditoriaEl.innerHTML = `
        <div class="border border-dashed border-slate-800 rounded-2xl p-12 text-center text-slate-500 text-sm">
          Nenhum evento de auditoria encontrado com os filtros atuais.
        </div>`;
      return;
    }

    listaAuditoriaEl.innerHTML = `
      <div class="relative border-l-2 border-slate-800 ml-3 pl-6 space-y-4">
        ${data.logs
          .map((log) => {
            const st = estiloAuditoria(log.acao);
            const linhasDetalhes = log.detalhes
              .map((linha) => {
                if (linha.includes("→")) {
                  const [campo, valor] = linha.split(/:(.+)/);
                  const [antes, depois] = (valor || "").split("→");
                  return `
                    <li class="text-xs text-slate-300 flex flex-wrap items-center gap-1.5">
                      <span class="font-medium text-slate-400">${campo.trim()}:</span>
                      <span class="bg-rose-950/50 text-rose-300/90 border border-rose-900/50 px-1.5 py-0.5 rounded line-through">${(antes || "").trim()}</span>
                      <span class="text-slate-500">→</span>
                      <span class="bg-emerald-950/50 text-emerald-300 border border-emerald-900/50 px-1.5 py-0.5 rounded font-medium">${(depois || "").trim()}</span>
                    </li>`;
                }
                return `<li class="text-xs text-slate-400">• ${linha}</li>`;
              })
              .join("");

            return `
            <div class="relative bg-slate-900 border ${st.borda} rounded-xl p-4 transition">
              <span class="absolute -left-[31px] top-5 w-3 h-3 rounded-full ${st.ponto} ring-4"></span>

              <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${st.badge}">
                    ${log.acao}
                  </span>
                  <span class="text-[11px] font-medium bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
                    ${log.entidade} #${log.entidade_id}
                  </span>
                  <h3 class="text-sm font-semibold text-slate-100">${log.titulo}</h3>
                </div>

                <span class="text-[11px] font-mono text-slate-400">
                  ${formatarDataHoraBR(log.criado_em)}
                </span>
              </div>

              <ul class="space-y-1.5 pt-1 border-t border-slate-800/80">
                ${linhasDetalhes}
              </ul>
            </div>`;
          })
          .join("")}
      </div>`;
  } catch {
    listaAuditoriaEl.innerHTML = `
      <div class="bg-rose-950/40 border border-rose-800 rounded-xl p-4 text-xs text-rose-300">
        Erro ao carregar os logs de auditoria. Verifique se o Uvicorn está rodando.
      </div>`;
  }
}

audBuscaInput.addEventListener("input", carregarAuditoria);
audFiltroEntidade.addEventListener("change", carregarAuditoria);
audFiltroAcao.addEventListener("change", carregarAuditoria);
btnAtualizarAuditoria.addEventListener("click", carregarAuditoria);

// ==================== INICIALIZAÇÃO ====================

clinicaSelect.addEventListener("change", () => {
  buscaCpfInput.value = "";
  definirPacienteSelecionado(null);
  carregarConsultas();
  if (!viewPacientes.classList.contains("hidden")) carregarPacientes();
  if (!viewAuditoria.classList.contains("hidden")) carregarAuditoria();
});

dataConsultaInput.value = hojeISO();
filtroDataInput.value = hojeISO();
carregarConsultas();