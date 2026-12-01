type Prioridade = "Urgente" | "Média" | "Baixa";

interface Consulta {
  id: number;
  clinica_id: number;
  paciente_nome: string;
  cpf: string;
  horario: string;
  sintomas: string;
  prioridade: Prioridade;
  status: "Aguardando" | "Atendida";
  observacao_medica: string;
}

const API_URL = "http://127.0.0.1:8000";

const clinicaSelect = document.getElementById("clinica-select") as HTMLSelectElement;
const form = document.getElementById("form-consulta") as HTMLFormElement;
const cpfInput = document.getElementById("cpf") as HTMLInputElement;
const listaEl = document.getElementById("lista-consultas") as HTMLDivElement;
const contadorEl = document.getElementById("contador-fila") as HTMLSpanElement;
const feedbackEl = document.getElementById("feedback") as HTMLDivElement;

// Máscara automática enquanto digita: 000.000.000-00
cpfInput.addEventListener("input", () => {
  let v = cpfInput.value.replace(/\D/g, "").slice(0, 11);
  v = v.replace(/(\d{3})(\d)/, "$1.$2");
  v = v.replace(/(\d{3})(\d)/, "$1.$2");
  v = v.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  cpfInput.value = v;
});

function corBadge(prioridade: Prioridade): string {
  if (prioridade === "Urgente") return "bg-rose-500/15 text-rose-400 border-rose-500/30";
  if (prioridade === "Média") return "bg-amber-500/15 text-amber-400 border-amber-500/30";
  return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
}

function mostrarFeedback(mensagem: string, erro = false): void {
  feedbackEl.className = erro
    ? "mt-4 p-3 rounded-lg text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30"
    : "mt-4 p-3 rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30";
  feedbackEl.textContent = mensagem;
  feedbackEl.classList.remove("hidden");
}

async function carregarConsultas(): Promise<void> {
  const clinicaId = Number(clinicaSelect.value);
  try {
    const res = await fetch(`${API_URL}/consultas/${clinicaId}`);
    const consultas: Consulta[] = await res.json();

    contadorEl.textContent = `${consultas.length} paciente(s)`;

    if (consultas.length === 0) {
      listaEl.innerHTML = `
        <div class="border border-dashed border-slate-800 rounded-2xl p-10 text-center text-slate-500 text-sm">
          Nenhum paciente na fila desta unidade hoje.
        </div>`;
      return;
    }

    listaEl.innerHTML = consultas
      .map((c) => {
        const atendida = c.status === "Atendida";
        return `
        <div class="bg-slate-900 border ${atendida ? "border-slate-800/60 opacity-75" : "border-slate-800"} rounded-xl p-4 flex items-start justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-mono bg-slate-800 px-2 py-0.5 rounded text-slate-300">${c.horario}</span>
              <h3 class="font-semibold text-sm ${atendida ? "line-through text-slate-400" : "text-slate-100"}">${c.paciente_nome}</h3>
              <span class="text-[11px] font-mono text-slate-500">${c.cpf}</span>
              <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${corBadge(c.prioridade)}">
                ${c.prioridade}
              </span>
            </div>
            <p class="text-xs text-slate-400">${c.sintomas}</p>
            ${
              atendida && c.observacao_medica
                ? `<p class="text-xs text-emerald-300/90 bg-emerald-950/40 border border-emerald-900/60 rounded-md px-2.5 py-1.5 mt-1">
                    <strong>Conduta:</strong> ${c.observacao_medica}
                   </p>`
                : ""
            }
          </div>

          <div class="shrink-0">
            ${
              atendida
                ? `<span class="text-xs text-emerald-400 font-medium">✓ Atendida</span>`
                : `<button data-id="${c.id}" class="btn-atender bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-slate-200 text-xs font-medium px-3 py-2 rounded-lg transition cursor-pointer">
                    Concluir
                  </button>`
            }
          </div>
        </div>`;
      })
      .join("");

    document.querySelectorAll<HTMLButtonElement>(".btn-atender").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.id;
        const observacao = window.prompt("Registre a conduta ou observação médica do atendimento:");
        if (observacao === null) return;

        await fetch(`${API_URL}/consultas/${id}/atender`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ observacao_medica: observacao }),
        });
        carregarConsultas();
      });
    });
  } catch {
    listaEl.innerHTML = `
      <div class="bg-rose-950/40 border border-rose-800 rounded-xl p-4 text-xs text-rose-300">
        Erro ao conectar com o back-end. Verifique se o Uvicorn está rodando na porta 8000.
      </div>`;
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    clinica_id: Number(clinicaSelect.value),
    paciente_nome: (document.getElementById("paciente_nome") as HTMLInputElement).value,
    cpf: cpfInput.value,
    horario: (document.getElementById("horario") as HTMLInputElement).value,
    sintomas: (document.getElementById("sintomas") as HTMLTextAreaElement).value,
  };

  const res = await fetch(`${API_URL}/consultas`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json();

  if (!res.ok) {
    mostrarFeedback(data.detail || "Não foi possível agendar a consulta.", true);
    return;
  }

  mostrarFeedback(`Agendado! Triagem classificou como: ${data.prioridade_calculada}.`);
  form.reset();
  carregarConsultas();
});

clinicaSelect.addEventListener("change", carregarConsultas);
carregarConsultas();
