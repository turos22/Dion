import type { Icone } from "./catalogo";

export type Modelo = { nome: string; icone: Icone; frase: string; horarios: string[] };

export const GRUPOS_MODELOS: { nome: string; modelos: Modelo[] }[] = [
  {
    nome: "Saúde",
    modelos: [
      { nome: "Beba água", icone: "cup-water", frase: "Um copo d'água agora.", horarios: ["09:00", "12:00", "15:00", "18:00"] },
      { nome: "Escovar os dentes", icone: "tooth", frase: "Dois minutos, sem pressa.", horarios: ["08:00", "22:00"] },
      { nome: "Tomar banho", icone: "shower", frase: "Hora do banho.", horarios: [] },
      { nome: "Ir para a cama cedo", icone: "weather-night", frase: "Desligue as telas e descanse.", horarios: ["22:30"] },
      { nome: "Acordar cedo", icone: "weather-sunny", frase: "Bom dia! Levante sem soneca.", horarios: ["06:30"] },
      { nome: "Tomar remédio", icone: "pill", frase: "Não esqueça o remédio.", horarios: ["08:00"] },
      { nome: "Coma frutas", icone: "food-apple", frase: "Uma fruta no lanche.", horarios: ["16:00"] },
    ],
  },
  {
    nome: "Mente",
    modelos: [
      { nome: "Meditação", icone: "meditation", frase: "Respire por alguns minutos.", horarios: ["07:00"] },
      { nome: "Escrever um diário", icone: "notebook", frase: "Como foi o seu dia?", horarios: ["21:30"] },
      { nome: "Ler", icone: "book-open-variant", frase: "Algumas páginas hoje.", horarios: ["21:00"] },
    ],
  },
  {
    nome: "Vida",
    modelos: [
      { nome: "Estudar", icone: "school", frase: "Um pouco por dia.", horarios: ["19:00"] },
      { nome: "Exercício", icone: "dumbbell", frase: "Mexa o corpo.", horarios: ["18:00"] },
      { nome: "Caminhar", icone: "walk", frase: "Uma volta no quarteirão.", horarios: [] },
      { nome: "Alongar", icone: "yoga", frase: "Alongue-se por cinco minutos.", horarios: [] },
    ],
  },
];

export function modeloPorNome(nome: string): Modelo | undefined {
  return GRUPOS_MODELOS.flatMap((g) => g.modelos).find((m) => m.nome === nome);
}
