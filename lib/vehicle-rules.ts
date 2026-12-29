// Cadastro rápido do carro: um campo só ("Onix prata 2020") vira marca, modelo, versão, ano e cor.
// Regras puras (sem banco), usadas no formulário e nos testes.
import type { VehicleSize } from "./sales-rules";

type Model = { name: string; brand: string; size: VehicleSize };

const C = "carro", S = "suv", P = "caminhonete";
const table: Record<string, [string, VehicleSize][]> = {
  Chevrolet: [["Onix Plus", C], ["Onix", C], ["Prisma", C], ["Celta", C], ["Corsa", C], ["Classic", C], ["Agile", C], ["Cobalt", C], ["Cruze", C], ["Spin", C], ["Joy", C], ["Camaro", C], ["Tracker", S], ["Equinox", S], ["Trailblazer", S], ["Captiva", S], ["S10", P], ["Montana", P], ["Silverado", P]],
  Fiat: [["Grand Siena", C], ["Uno", C], ["Mobi", C], ["Argo", C], ["Cronos", C], ["Palio", C], ["Siena", C], ["Punto", C], ["Bravo", C], ["Doblò", C], ["Fiorino", C], ["Idea", C], ["Pulse", S], ["Fastback", S], ["Strada", P], ["Toro", P], ["Titano", P]],
  Volkswagen: [["Gol", C], ["Voyage", C], ["Polo", C], ["Virtus", C], ["Fox", C], ["CrossFox", C], ["SpaceFox", C], ["Up", C], ["Jetta", C], ["Golf", C], ["Fusca", C], ["Kombi", C], ["T-Cross", S], ["Nivus", S], ["Taos", S], ["Tiguan", S], ["Tera", S], ["Saveiro", P], ["Amarok", P]],
  Ford: [["Ka", C], ["Fiesta", C], ["Focus", C], ["Fusion", C], ["EcoSport", S], ["Territory", S], ["Bronco", S], ["Edge", S], ["Ranger", P], ["Maverick", P], ["F-250", P]],
  Toyota: [["Corolla Cross", S], ["Corolla", C], ["Etios", C], ["Yaris", C], ["SW4", S], ["RAV4", S], ["Hilux", P], ["Bandeirante", P]],
  Honda: [["Fit", C], ["City", C], ["Civic", C], ["HR-V", S], ["WR-V", S], ["CR-V", S], ["ZR-V", S]],
  Hyundai: [["HB20S", C], ["HB20", C], ["Elantra", C], ["Azera", C], ["Creta", S], ["Tucson", S], ["ix35", S], ["Santa Fe", S], ["HR", P]],
  Renault: [["Kwid", C], ["Sandero", C], ["Stepway", C], ["Logan", C], ["Clio", C], ["Symbol", C], ["Fluence", C], ["Duster Oroch", P], ["Oroch", P], ["Duster", S], ["Captur", S], ["Kardian", S], ["Master", C]],
  Nissan: [["March", C], ["Versa", C], ["Sentra", C], ["Livina", C], ["Kicks", S], ["Frontier", P]],
  Jeep: [["Renegade", S], ["Compass", S], ["Commander", S], ["Wrangler", S], ["Gladiator", P]],
  Mitsubishi: [["Lancer", C], ["ASX", S], ["Outlander", S], ["Eclipse Cross", S], ["Pajero", S], ["L200", P]],
  Peugeot: [["2008", S], ["3008", S], ["208", C], ["207", C], ["206", C], ["308", C], ["408", C], ["Partner", C]],
  "Citroën": [["C4 Cactus", S], ["Aircross", S], ["C3", C], ["C4", C], ["Basalt", S]],
  Kia: [["Picanto", C], ["Cerato", C], ["Soul", C], ["Sportage", S], ["Sorento", S], ["Stonic", S]],
  "Caoa Chery": [["Tiggo 5X", S], ["Tiggo 7", S], ["Tiggo 8", S], ["Tiggo 2", S], ["Arrizo", C], ["QQ", C]],
  BYD: [["Dolphin Mini", C], ["Dolphin", C], ["Seal", C], ["Song", S], ["Yuan", S], ["Tan", S], ["Shark", P]],
  RAM: [["Rampage", P], ["1500", P], ["2500", P], ["3500", P]],
  GWM: [["Haval H6", S], ["Ora", C], ["Poer", P]],
};
export const vehicleModels: Model[] = Object.entries(table).flatMap(([brand, list]) => list.map(([name, size]) => ({ name, brand, size })));

const brandAliases: Record<string, string> = {
  chevrolet: "Chevrolet", chevy: "Chevrolet", gm: "Chevrolet", fiat: "Fiat", volkswagen: "Volkswagen", volks: "Volkswagen", vw: "Volkswagen", ford: "Ford",
  toyota: "Toyota", honda: "Honda", hyundai: "Hyundai", renault: "Renault", nissan: "Nissan", jeep: "Jeep", mitsubishi: "Mitsubishi", peugeot: "Peugeot",
  citroen: "Citroën", kia: "Kia", chery: "Caoa Chery", caoa: "Caoa Chery", byd: "BYD", ram: "RAM", gwm: "GWM", haval: "GWM", bmw: "BMW", audi: "Audi",
  mercedes: "Mercedes-Benz", "mercedes-benz": "Mercedes-Benz", volvo: "Volvo", suzuki: "Suzuki", "land rover": "Land Rover", jac: "JAC", lifan: "Lifan",
};
export const colors: Record<string, string> = {
  branco: "Branco", branca: "Branco", preto: "Preto", preta: "Preto", prata: "Prata", cinza: "Cinza", grafite: "Grafite", chumbo: "Chumbo",
  vermelho: "Vermelho", vermelha: "Vermelho", azul: "Azul", verde: "Verde", amarelo: "Amarelo", amarela: "Amarelo", bege: "Bege", marrom: "Marrom",
  dourado: "Dourado", dourada: "Dourado", vinho: "Vinho", laranja: "Laranja", roxo: "Roxo", roxa: "Roxo", rosa: "Rosa", champagne: "Champagne",
};

/** Sem acento, minúsculo, hífen vira espaço: "T-Cross" → "t cross". */
const norm = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-_/]+/g, " ").replace(/\s+/g, " ").trim();
const words = (text: string) => norm(text).split(" ").filter(Boolean);

/** Placa sem traço e em maiúsculas; "" se vazio. */
export function cleanPlate(text: string) { return text.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
/** ABC1234 (antiga) ou ABC1D23 (Mercosul). */
export function isPlate(text: string) { return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(cleanPlate(text)); }

export type ParsedVehicle = { brand: string; model: string; version: string; year: string; color: string; plate: string; size: VehicleSize | null };

/** "onix prata 2020" → Chevrolet Onix, Prata, 2020, porte carro. Modelo desconhecido fica como foi digitado. */
export function parseVehicleText(text: string): ParsedVehicle {
  const raw = text.trim().split(/\s+/).filter(Boolean);
  const out: ParsedVehicle = { brand: "", model: "", version: "", year: "", color: "", plate: "", size: null };
  const rest: string[] = [];
  const maxYear = new Date().getFullYear() + 1;
  const yearLike = raw.filter((t) => /^(19|20)\d{2}$/.test(t) && Number(t) <= maxYear);
  const modelNames = new Set(vehicleModels.map((m) => norm(m.name)));
  // "2008" pode ser o Peugeot: só vira ano se houver outro ano ou se não for nome de modelo
  const yearToken = raw.length < 2 ? undefined : yearLike.length > 1 ? yearLike.find((t) => !modelNames.has(t)) ?? yearLike[yearLike.length - 1] : yearLike.find((t) => !modelNames.has(t));
  for (const token of raw) {
    const n = norm(token);
    if (!out.plate && /\d/.test(token) && isPlate(token)) { out.plate = cleanPlate(token); continue; }
    if (!out.year && token === yearToken) { out.year = n; continue; }
    if (!out.color && colors[n]) { out.color = colors[n]; continue; }
    rest.push(token);
  }
  // marca escrita (aceita duas palavras: "land rover", "mercedes benz")
  for (let i = 0; i < rest.length; i++) {
    const two = i + 1 < rest.length ? norm(rest[i] + " " + rest[i + 1]) : "";
    const twoHit = two ? brandAliases[two] ?? brandAliases[two.replace(" ", "-")] : undefined;
    const hit = twoHit ?? brandAliases[norm(rest[i])];
    if (hit) { out.brand = hit; rest.splice(i, twoHit ? 2 : 1); break; }
  }
  // modelo conhecido: o nome mais longo que aparece em sequência
  const tokens = rest.map(norm);
  let best: { model: Model; start: number; len: number } | null = null;
  for (const model of vehicleModels) {
    if (out.brand && model.brand !== out.brand) continue;
    const mw = words(model.name), joined = mw.join("");
    for (let i = 0; i < tokens.length; i++) {
      const len = tokens.slice(i, i + mw.length).join(" ") === mw.join(" ") ? mw.length : tokens[i].replace(/ /g, "") === joined ? 1 : 0;
      if (len && (!best || joined.length > words(best.model.name).join("").length)) best = { model, start: i, len };
    }
  }
  if (best) {
    out.model = best.model.name; out.brand ||= best.model.brand; out.size = best.model.size;
    out.version = rest.filter((_, i) => i < best.start || i >= best.start + best.len).join(" ");
  } else {
    const typed = rest.join(" ");
    out.model = typed ? typed[0].toUpperCase() + typed.slice(1) : "";
  }
  return out;
}

/** Porte pelo nome do modelo cadastrado (para já puxar o preço de SUV ou caminhonete). */
export function vehicleSizeOf(v: { brand?: string; model?: string } | null | undefined): VehicleSize | null {
  if (!v?.model) return null;
  return parseVehicleText(`${v.brand ?? ""} ${v.model}`).size;
}

/** Sugestões enquanto digita: modelos que começam com o que foi escrito. */
export function suggestModels(text: string, limit = 4): Model[] {
  const last = norm(text).split(" ").filter((w) => !colors[w] && !/^\d{4}$/.test(w));
  const q = last.filter((w) => !brandAliases[w]).join(" ");
  if (q.length < 2) return [];
  const brand = last.map((w) => brandAliases[w]).find(Boolean);
  const exact = parseVehicleText(text);
  if (exact.size && norm(exact.model) === q) return [];
  return vehicleModels.filter((m) => (!brand || m.brand === brand) && norm(m.name).replace(/ /g, "").startsWith(q.replace(/ /g, ""))).slice(0, limit);
}
