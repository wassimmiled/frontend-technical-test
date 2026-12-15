import { normalizeText as normalize } from './text'

// One emoji and its French accessible name (used as aria-label and for searching).
export interface EmojiOption {
  emoji: string
  label: string
}

export interface EmojiCategory {
  id: string
  label: string
  icon: string
  emojis: EmojiOption[]
}

/**
 * Parses a category written as "emoji name, emoji name": the emoji, a space, its French accessible name (no commas in names).
 *
 * @param list - Entries like "😀 Sourire", separated by commas.
 * @returns The emojis with their accessible names.
 */
const parse = (list: string): EmojiOption[] =>
  list.trim().split(/,\s*/).map(item => ({ emoji: item.slice(0, item.indexOf(' ')), label: item.slice(item.indexOf(' ') + 1).trim() }))

// The picker's tabs. Names must not contain commas (see parse).
export const CATEGORIES: EmojiCategory[] = [
  { id: 'faces', label: 'Visages', icon: '😀', emojis: parse(`
    😀 Sourire, 😃 Grand sourire, 😄 Sourire joyeux, 😁 Sourire épanoui, 😆 Rire, 😅 Soulagé,
    😂 Rire aux larmes, 🤣 Mort de rire, 🙂 Léger sourire, 🙃 Visage à l’envers, 😉 Clin d’œil,
    😊 Joues rouges, 😇 Ange, 🥰 Amoureux, 😍 Yeux en cœur, 😘 Bisou, 😋 Miam, 😛 Langue tirée,
    😜 Clin d’œil langue tirée, 🤪 Fou, 🤗 Câlin, 🤔 Réflexion, 🤨 Sceptique, 😐 Neutre, 😶 Sans voix,
    🙄 Yeux au ciel, 😏 Malicieux, 😬 Grimace, 😌 Apaisé, 😴 Endormi, 😷 Masque, 🤒 Malade, 🥵 Chaud,
    🥶 Froid, 😎 Lunettes de soleil, 🤓 Intello, 😕 Perplexe, 😟 Inquiet, 😮 Surpris, 😲 Stupéfait,
    😳 Gêné, 🥺 Supplication, 😢 Triste, 😭 Pleure, 😱 Effrayé, 😞 Déçu, 😤 Agacé, 😡 En colère,
    🤬 Insultes, 🥳 Fête
  `) },
  { id: 'gestures', label: 'Gestes', icon: '👍', emojis: parse(`
    👍 Pouce levé, 👎 Pouce baissé, 👌 OK, ✌️ Victoire, 🤞 Doigts croisés, 🤟 Je t’aime,
    👈 Main vers la gauche, 👉 Main vers la droite, 👆 Main vers le haut, 👇 Main vers le bas,
    ☝️ Index levé, ✋ Main levée, 👋 Bonjour, 👏 Applaudissements, 🙌 Bravo, 🙏 Merci,
    🤝 Poignée de main, 💪 Force, 🤷 Haussement d’épaules, 🤦 Facepalm, 🙋 Je lève la main, 🙇 Révérence,
    👀 Regard
  `) },
  { id: 'symbols', label: 'Cœurs et symboles', icon: '❤️', emojis: parse(`
    ❤️ Cœur, 🧡 Cœur orange, 💛 Cœur jaune, 💚 Cœur vert, 💙 Cœur bleu, 💜 Cœur violet, 🖤 Cœur noir,
    💔 Cœur brisé, 💕 Deux cœurs, 💯 Cent points, 🔥 Feu, ✨ Étincelles, ⭐ Étoile, 🎉 Célébration,
    🎊 Confettis, ✅ Validé, ❌ Refusé, ⚠️ Attention, ❓ Question, ❗ Exclamation, 💬 Bulle de dialogue
  `) },
  { id: 'objects', label: 'Objets et vente', icon: '📦', emojis: parse(`
    💰 Sac d’argent, 💵 Billet, 💳 Carte bancaire, 🏷️ Étiquette, 🛒 Panier, 📦 Colis, 🚚 Livraison,
    📍 Lieu, 📞 Téléphone, 📱 Mobile, 💻 Ordinateur, 🎧 Casque, 📷 Appareil photo, 🔑 Clé,
    🔧 Clé à molette, 🛠️ Bricolage, ⏰ Réveil, 📅 Calendrier, 📝 Note, ✉️ Courrier, 🎁 Cadeau
  `) },
  { id: 'places', label: 'Transports et lieux', icon: '🚗', emojis: parse(`
    🚗 Voiture, 🚲 Vélo, 🏍️ Moto, 🚌 Bus, 🚆 Train, ✈️ Avion, 🏠 Maison, 🏢 Immeuble,
    🏡 Maison avec jardin, 🗺️ Carte du monde, 🛣️ Route, ⛽ Carburant, 🅿️ Parking
  `) },
  { id: 'nature', label: 'Nature et nourriture', icon: '🌳', emojis: parse(`
    🌞 Soleil, 🌧️ Pluie, ❄️ Neige, 🌈 Arc-en-ciel, 🌳 Arbre, 🌸 Fleur, 🐶 Chien, 🐱 Chat, ☕ Café,
    🍕 Pizza, 🍎 Pomme, 🍷 Vin, 🍺 Bière, 🎂 Gâteau
  `) },
]

// Every emoji, flat. KNOWN is the allow-list used to validate what comes back from localStorage.
export const EMOJIS: EmojiOption[] = CATEGORIES.flatMap(c => c.emojis)
const KNOWN = new Set(EMOJIS.map(o => o.emoji))
/**
 * Type guard: is this value an emoji of the picker?
 *
 * @param value - Any value (e.g. read from localStorage).
 * @returns True if it is one of the emojis of the picker.
 */
export const isKnownEmoji = (value: unknown): value is string => typeof value === 'string' && KNOWN.has(value)

/**
 * Emojis whose name contains the query (accent and case insensitive). Empty query: nothing.
 *
 * @param query - Text typed by the user.
 * @returns The matching emojis (empty for an empty query).
 */
export function searchEmojis(query: string): EmojiOption[] {
  const q = normalize(query)
  if (!q) return []
  return EMOJIS.filter(o => normalize(o.label).includes(q))
}

/**
 * Inserts text at the caret / replaces the selection. Returns null if the result would exceed maxLength.
 *
 * @param value - The current text.
 * @param text - The text to insert.
 * @param start - Selection start (caret position).
 * @param end - Selection end.
 * @param maxLength - The longest allowed result.
 * @returns The new text and caret position, or null if it would be too long.
 */
export function insertAt(
  value: string,
  text: string,
  start: number,
  end: number,
  maxLength: number
): { value: string; caret: number } | null {
  const next = value.slice(0, start) + text + value.slice(end)
  if (next.length > maxLength) return null
  return { value: next, caret: start + text.length }
}
