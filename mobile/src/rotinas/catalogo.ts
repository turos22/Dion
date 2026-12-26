export const ICONES = [
  "cup-water", "tooth", "shower", "weather-night", "weather-sunny", "pill", "food-apple", "meditation",
  "notebook", "book-open-variant", "school", "dumbbell", "walk", "yoga", "bike", "swim",
  "run", "heart-pulse", "sleep", "bed", "alarm", "coffee", "tea", "carrot",
  "silverware-fork-knife", "music", "guitar-acoustic", "palette", "pencil", "laptop", "broom", "washing-machine",
  "flower", "sprout", "dog", "cat", "cash", "phone-off", "emoticon-happy", "hand-heart",
] as const;

export type Icone = (typeof ICONES)[number];

export function iconeDe(chave: string): Icone | "repeat" {
  return (ICONES as readonly string[]).includes(chave) ? (chave as Icone) : "repeat";
}
