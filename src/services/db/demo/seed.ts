import { DEMO_USER } from "@/utils/demo";

/**
 * Dados fictícios do modo demonstração. As datas são relativas ao dia em
 * que a demo é aberta, então o dashboard e o mapa de hospedagem sempre
 * mostram movimento no mês atual.
 */

type Row = Record<string, any>;
export type DemoStore = Record<string, Row[]>;

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOffset = (days: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
};
const day = (days: number) => isoDate(dayOffset(days));
const ts = (days: number) => dayOffset(days).toISOString();

// Gerador determinístico: a demo abre sempre igual
let seed = 42;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const between = (min: number, max: number) => Math.round(min + rand() * (max - min));

const uid = (prefix: string, n: number) =>
  `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;

const CLIENTS = [
  "Ana Paula Ribeiro", "Bruno Carvalho", "Camila Souza", "Diego Martins",
  "Eduardo Lima", "Fernanda Alves", "Gabriel Rocha", "Helena Costa",
  "Igor Mendes", "Juliana Freitas", "Lucas Barbosa", "Mariana Teixeira",
  "Nathalia Gomes", "Otávio Pereira", "Patrícia Nunes", "Rafael Cardoso",
  "Sabrina Moreira", "Thiago Araújo", "Vanessa Duarte", "William Santos",
] as const;

const STATES = ["SP", "RJ", "MG", "CE", "PR", "RS", "BA", "DF", "SC", "PE", "GO"] as const;
const HOTELS = [
  "Pousada Vento Leste", "Hotel Maré Alta", "Hostel Duna Azul",
  "Pousada Recanto do Sol", "Camping Brisa Mar", "Chalés da Lagoa",
] as const;

const phone = () => `+55 85 9${between(8000, 9999)}-${between(1000, 9999)}`;

export function createDemoSeed(): DemoStore {
  seed = 42;

  /* ---------------- vendedores ---------------- */
  const sellers: Row[] = [
    "Marina Lopes", "Caio Henrique", "Larissa Melo", "Pedro Antunes", "Júlia Prado",
  ].map((name, i) => ({
    id: uid("5e11e700", i + 1),
    name,
    phone: phone(),
    photo_url: null,
    active: i !== 4,
    created_at: ts(-200 + i),
  }));
  const activeSellers = sellers.filter((s) => s.active);

  /* ---------------- parceiros (operadoras / pousadas) ---------------- */
  const operatorDefs: [string, "OPERADORA" | "POUSADA"][] = [
    ["Rota do Sol Turismo", "OPERADORA"],
    ["Dunas Expedições", "OPERADORA"],
    ["Mar Aberto Passeios", "OPERADORA"],
    ["Trilhas do Litoral", "OPERADORA"],
    ["Pousada Vento Leste", "POUSADA"],
    ["Pousada Recanto do Sol", "POUSADA"],
    ["Chalés da Lagoa", "POUSADA"],
  ];
  const operators: Row[] = operatorDefs.map(([name, type], i) => ({
    id: uid("0be2a700", i + 1),
    name,
    type,
    whatsapp: `5585999${String(100000 + i * 1111).slice(0, 6)}`,
    active: i !== 3,
    photo_url: null,
    created_at: ts(-300 + i),
  }));

  /* ---------------- tabela de preços (passeios) ---------------- */
  const tours: [string, number, string][] = [
    ["Passeio de Buggy - Litoral Leste", 180, "PASSEIO"],
    ["Passeio de Buggy - Litoral Oeste", 200, "PASSEIO"],
    ["Lagoas Paradisíacas (4x4)", 150, "PASSEIO"],
    ["Pôr do Sol na Duna", 60, "PASSEIO"],
    ["Passeio de Barco ao Entardecer", 120, "PASSEIO"],
    ["Mergulho com Snorkel", 140, "PASSEIO"],
    ["Transfer IN - Aeroporto x Hotel", 90, "TRANSFER"],
    ["Transfer OUT - Hotel x Aeroporto", 90, "TRANSFER"],
    ["City Tour Histórico", 80, "PASSEIO"],
    ["Diária Pousada - Quarto Duplo", 320, "HOSPEDAGEM"],
    ["Diária Pousada - Suíte Família", 480, "HOSPEDAGEM"],
  ];
  const pricebook: Row[] = [];
  operators.forEach((op, oi) => {
    const items =
      op.type === "POUSADA" ? tours.filter((t) => t[2] === "HOSPEDAGEM") : tours.filter((t) => t[2] !== "HOSPEDAGEM");
    items.forEach(([name, net, category], ii) => {
      pricebook.push({
        id: uid("9b1ce000", oi * 100 + ii + 1),
        partner_id: op.id,
        name,
        net: net + oi * 10,
        category,
        active: true,
        created_at: ts(-250),
        updated_at: ts(-250),
      });
    });
  });

  /* ---------------- reservas ---------------- */
  const reservations: Row[] = [];
  const reservation_items: Row[] = [];
  const passengers: Row[] = [];
  const tourOperators = operators.filter((o) => o.type === "OPERADORA" && o.active);

  for (let i = 0; i < 26; i++) {
    const op = pick(tourOperators);
    const seller = pick(activeSellers);
    const date = day(between(-55, 25));
    const id = uid("4e5e4000", i + 1);
    const opItems = pricebook.filter((p) => p.partner_id === op.id);
    const nItems = between(1, 3);
    const nPax = between(1, 4);

    let total = 0;
    for (let k = 0; k < nItems; k++) {
      const pb = pick(opItems);
      const subtotal = pb.net * nPax;
      total += subtotal;
      reservation_items.push({
        id: uid("17e40000", i * 10 + k + 1),
        reservation_id: id,
        pricebook_id: pb.id,
        name: pb.name,
        category: pb.category,
        date,
        qty: nPax,
        net: pb.net,
        transfer_multiplier: 1,
        subtotal,
        created_at: ts(-60),
      });
    }

    const contractor = CLIENTS[i % CLIENTS.length];
    for (let k = 0; k < nPax; k++) {
      passengers.push({
        id: uid("9a55e000", i * 10 + k + 1),
        reservation_id: id,
        name: k === 0 ? contractor : `${pick(CLIENTS).split(" ")[0]} ${contractor.split(" ")[1]}`,
        phone: k === 0 ? phone() : null,
        is_infant: k === 3,
        created_at: ts(-60),
      });
    }

    const entry = Math.round(total * pick([0, 0.3, 0.5, 1]));
    reservations.push({
      id,
      code: `TH${date.replace(/-/g, "")}${String(i + 1).padStart(3, "0")}`,
      contractor_name: contractor,
      embark_place: pick(HOTELS),
      date,
      entry_value: entry,
      total_items_net: total,
      remaining: total - entry,
      operator_id: op.id,
      seller_id: seller.id,
      notes: null,
      created_at: ts(between(-70, -1)),
      updated_at: ts(-1),
    });
  }

  /* ---------------- vendas (planilha) ---------------- */
  const spreadsheet_sales: Row[] = [];
  for (let i = 0; i < 70; i++) {
    const pix = between(150, 2400);
    spreadsheet_sales.push({
      id: uid("5a1e5000", i + 1),
      cliente: pick(CLIENTS),
      estado: pick(STATES),
      data: day(-between(0, 75)),
      vendedor: pick(activeSellers).name,
      pix,
      comissao: Math.round(pix * pick([0.08, 0.1, 0.12])),
      tipo: pick(["PIX", "PIX", "LINK DE PAGAMENTO"]),
      conta: pick(["CONTA PRINCIPAL", "CONTA SECUNDÁRIA"]),
      user_id: DEMO_USER.id,
      created_at: ts(-1),
    });
  }

  /* ---------------- vouchers ---------------- */
  const vouchers: Row[] = [];
  const voucher_itens: Row[] = [];
  reservations.slice(0, 10).forEach((r, i) => {
    const op = operators.find((o) => o.id === r.operator_id)!;
    const seller = sellers.find((s) => s.id === r.seller_id)!;
    const items = reservation_items.filter((it) => it.reservation_id === r.id);
    const pax = passengers.filter((p) => p.reservation_id === r.id);
    const id = uid("70c4e000", i + 1);

    const itens = items.map((it, k) => ({
      descricao: it.name,
      data: it.date,
      hora: pick(["07:30", "08:00", "09:00", "14:00", "16:30"]),
      observacoes: k === 0 ? "Levar protetor solar e água" : "",
    }));
    const passageiros = pax.map((p) => ({ nome: p.name, telefone: p.phone ?? "", colo: !!p.is_infant }));
    const payload = {
      codigo: r.code,
      contratante: r.contractor_name,
      telefone: pax[0]?.phone ?? "",
      embarque: r.embark_place,
      operadora: op.name,
      vendedor: seller.name,
      itens,
      passageiros,
      total: r.total_items_net,
      entrada: r.entry_value,
      restante: r.remaining,
      observacoes: "Taxas de preservação ambiental não inclusas.",
    };

    vouchers.push({
      id,
      codigo: r.code,
      reserva_id: r.id,
      vendedor_id: seller.id,
      cliente_nome: r.contractor_name,
      telefone: payload.telefone,
      hotel: r.embark_place,
      seller_name: seller.name,
      operator_name: op.name,
      valor_total_centavos: r.total_items_net * 100,
      entrada_centavos: r.entry_value * 100,
      restante_centavos: r.remaining * 100,
      obs: payload.observacoes,
      status: "EMITIDO",
      issued_at: r.created_at,
      emitido_em: r.created_at,
      payload,
      created_at: r.created_at,
    });
    itens.forEach((it, k) =>
      voucher_itens.push({ id: uid("70c41700", i * 10 + k + 1), voucher_id: id, ...it })
    );
  });

  /* ---------------- hospedagem ---------------- */
  const unitDefs: Row[] = [
    { name: "Quarto 01 - Casal", type: "private_room", booking_mode: "exclusive", capacity: 2, price_mode: "per_unit", nightly_rate: 220 },
    { name: "Quarto 02 - Família", type: "private_room", booking_mode: "exclusive", capacity: 4, price_mode: "per_unit", nightly_rate: 340 },
    { name: "Dormitório Misto (8 camas)", type: "dorm", booking_mode: "shared", capacity: 8, price_mode: "per_person", nightly_rate: 75 },
    { name: "Dormitório Feminino (6 camas)", type: "dorm", booking_mode: "shared", capacity: 6, price_mode: "per_person", nightly_rate: 80 },
    { name: "Área de Camping", type: "camping_tent", booking_mode: "shared", capacity: 20, price_mode: "per_person", nightly_rate: 45 },
    { name: "Vaga Motorhome A", type: "camping_rv", booking_mode: "exclusive", capacity: 4, price_mode: "per_unit", nightly_rate: 120 },
    { name: "Chalé Vista Mar", type: "cabin", booking_mode: "exclusive", capacity: 3, price_mode: "per_unit", nightly_rate: 420 },
    { name: "Tenda Glamping", type: "glamping", booking_mode: "exclusive", capacity: 2, price_mode: "per_unit", nightly_rate: 380 },
  ];
  const lodging_units: Row[] = unitDefs.map((u, i) => ({
    id: uid("10d9e000", i + 1),
    ...u,
    description: null,
    active: true,
    sort_order: i,
    created_at: ts(-180),
    updated_at: ts(-180),
  }));

  const lodging_stays: Row[] = [];
  const stayPlan: [number, number, number, number, number][] = [
    // [unidade, início (dias a partir de hoje), noites, adultos, crianças]
    [0, -6, 3, 2, 0], [0, -2, 4, 2, 0], [0, 4, 3, 2, 0],
    [1, -3, 5, 2, 2], [1, 6, 4, 3, 1],
    [2, -4, 6, 3, 0], [2, -1, 3, 2, 0], [2, 1, 4, 2, 0],
    [3, -4, 4, 2, 0], [3, 3, 2, 3, 0],
    [4, -5, 7, 4, 2], [4, 0, 3, 2, 0],
    [5, -1, 5, 2, 1],
    [6, -8, 4, 2, 0], [6, 0, 2, 2, 1], [6, 5, 5, 2, 0],
    [7, -3, 3, 2, 0], [7, 8, 2, 2, 0],
  ];
  stayPlan.forEach(([ui, start, nights, adults, children], i) => {
    const unit = lodging_units[ui];
    const people = adults + children;
    const nightly = unit.price_mode === "per_person" ? unit.nightly_rate * people : unit.nightly_rate;
    const total = nightly * nights;
    const end = start + nights;
    // Quem sai hoje ainda está na casa; quem chega hoje ainda não fez check-in
    const status =
      end < 0 ? "checked_out" : start < 0 ? "checked_in" : start <= 3 ? "confirmed" : "reserved";
    lodging_stays.push({
      id: uid("57a90000", i + 1),
      code: `H${String(1000 + i * 37).slice(-4)}`,
      unit_id: unit.id,
      guest_name: CLIENTS[(i * 3) % CLIENTS.length],
      guest_phone: phone(),
      guest_document: null,
      check_in: day(start),
      check_out: day(end),
      adults,
      children,
      vehicle_plate: unit.type === "camping_rv" ? "ABC1D23" : null,
      status,
      nightly_rate: nightly,
      total,
      paid_amount: status === "checked_out" ? total : status === "reserved" ? 0 : Math.round(total / 2),
      seller_id: pick(activeSellers).id,
      source: pick(["Balcão", "WhatsApp", "Instagram", "Booking", "Indicação"]),
      notes: null,
      checked_in_at: status === "checked_in" || status === "checked_out" ? ts(start) : null,
      checked_out_at: status === "checked_out" ? ts(end) : null,
      created_at: ts(start - 10),
      updated_at: ts(start - 10),
    });
  });

  return {
    sellers,
    operators,
    pricebook,
    reservations,
    reservation_items,
    passengers,
    spreadsheet_sales,
    vouchers,
    voucher_itens,
    lodging_units,
    lodging_stays,
  };
}
