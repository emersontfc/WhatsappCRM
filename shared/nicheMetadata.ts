export interface NicheFieldDef {
  key: string;
  label: string;
  placeholder?: string;
  type: "text" | "select";
  options?: { value: string; label: string }[];
}

export const NICHE_PRODUCT_FIELDS: Partial<Record<string, NicheFieldDef[]>> = {
  pharmacy: [
    {
      key: "exige_receita",
      label: "Exige receita médica?",
      type: "select",
      options: [
        { value: "", label: "Selecionar..." },
        { value: "sim", label: "Sim (exige receita)" },
        { value: "nao", label: "Não (venda livre)" },
      ],
    },
    { key: "validade", label: "Validade", type: "text", placeholder: "Ex: 2027-06" },
    { key: "laboratorio", label: "Laboratório", type: "text", placeholder: "Ex: Medimoc" },
  ],
  real_estate: [
    {
      key: "finalidade",
      label: "Finalidade",
      type: "select",
      options: [
        { value: "", label: "Selecionar..." },
        { value: "Venda", label: "Venda" },
        { value: "Arrendamento", label: "Arrendamento" },
      ],
    },
    { key: "quartos", label: "Tipologia / Quartos", type: "text", placeholder: "Ex: T3" },
    { key: "area_m2", label: "Área (m²)", type: "text", placeholder: "Ex: 120" },
    { key: "zona", label: "Zona / Bairro", type: "text", placeholder: "Ex: Polana" },
  ],
  auto: [
    { key: "compatibilidade", label: "Marca / Modelo / Ano", type: "text", placeholder: "Ex: Toyota Corolla 2015–2022" },
    { key: "marca_peca", label: "Marca da peça", type: "text", placeholder: "Ex: Bosch / Original" },
    {
      key: "inclui_instalacao",
      label: "Inclui instalação?",
      type: "select",
      options: [
        { value: "", label: "Selecionar..." },
        { value: "Sim", label: "Sim" },
        { value: "Não", label: "Não (só a peça)" },
      ],
    },
  ],
  education: [
    { key: "duracao", label: "Duração", type: "text", placeholder: "Ex: 6 semanas" },
    {
      key: "turno",
      label: "Turno",
      type: "select",
      options: [
        { value: "", label: "Selecionar..." },
        { value: "Manhã", label: "Manhã" },
        { value: "Tarde", label: "Tarde" },
        { value: "Noite", label: "Noite" },
        { value: "Online", label: "Online" },
      ],
    },
    { key: "nivel", label: "Nível", type: "text", placeholder: "Ex: Iniciante" },
  ],
  restaurant: [
    { key: "tempo_preparo_min", label: "Tempo de preparo (min)", type: "text", placeholder: "Ex: 25" },
    { key: "serve_pessoas", label: "Serve quantas pessoas?", type: "text", placeholder: "Ex: 2" },
  ],
};

export function cleanMetadataRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const val = String(v ?? "").trim();
    if (k && val) out[k] = val.slice(0, 120);
  }
  return out;
}

export function formatProductMetadataLine(raw: unknown): string {
  const m = cleanMetadataRecord(raw);
  const parts: string[] = [];
  if (m.exige_receita === "sim") parts.push("⚠️ Exige receita médica");
  if (m.exige_receita === "nao") parts.push("Venda livre");
  if (m.validade) parts.push(`Val.: ${m.validade}`);
  if (m.laboratorio) parts.push(`Lab.: ${m.laboratorio}`);

  if (m.finalidade) parts.push(m.finalidade);
  if (m.quartos) parts.push(m.quartos);
  if (m.area_m2) parts.push(`${m.area_m2} m²`);
  if (m.zona) parts.push(m.zona);

  if (m.compatibilidade) parts.push(m.compatibilidade);
  if (m.marca_peca) parts.push(`Marca: ${m.marca_peca}`);
  if (m.inclui_instalacao) parts.push(`Instalação: ${m.inclui_instalacao}`);

  if (m.duracao) parts.push(`Duração: ${m.duracao}`);
  if (m.turno) parts.push(`Turno: ${m.turno}`);
  if (m.nivel) parts.push(`Nível: ${m.nivel}`);

  if (m.tempo_preparo_min) parts.push(`Preparo: ${m.tempo_preparo_min} min`);
  if (m.serve_pessoas) parts.push(`Serve: ${m.serve_pessoas}`);

  return parts.join(" · ");
}
