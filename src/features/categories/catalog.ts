import {
  Baby, BookOpen, Briefcase, Bike, Bus, CalendarCheck, Car, Coffee, Coins, Dumbbell, Ellipsis, Fuel, Gamepad2, Gift,
  GraduationCap, HandHeart, HeartPulse, House, Landmark, Laptop, Music, PawPrint, Percent, PiggyBank, Pill, Plane, Receipt,
  RotateCcw, Shirt, ShoppingCart, Smartphone, Sparkles, Store, Tag, TrendingUp, Tv, Utensils, Wifi, Wrench, Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/** Ícones que a pessoa pode escolher. A chave vai para o banco; o rótulo é lido por leitores de tela. */
export const categoryIcons: Array<{ key: string; label: string; Icon: LucideIcon }> = [
  { key: 'tag', label: 'Etiqueta', Icon: Tag },
  { key: 'shopping-cart', label: 'Carrinho', Icon: ShoppingCart },
  { key: 'utensils', label: 'Refeição', Icon: Utensils },
  { key: 'coffee', label: 'Café', Icon: Coffee },
  { key: 'bike', label: 'Entrega ou bicicleta', Icon: Bike },
  { key: 'bus', label: 'Ônibus', Icon: Bus },
  { key: 'car', label: 'Carro', Icon: Car },
  { key: 'fuel', label: 'Combustível', Icon: Fuel },
  { key: 'house', label: 'Casa', Icon: House },
  { key: 'wrench', label: 'Manutenção', Icon: Wrench },
  { key: 'zap', label: 'Energia', Icon: Zap },
  { key: 'wifi', label: 'Internet', Icon: Wifi },
  { key: 'smartphone', label: 'Celular', Icon: Smartphone },
  { key: 'receipt', label: 'Conta', Icon: Receipt },
  { key: 'heart-pulse', label: 'Saúde', Icon: HeartPulse },
  { key: 'pill', label: 'Remédio', Icon: Pill },
  { key: 'dumbbell', label: 'Academia', Icon: Dumbbell },
  { key: 'sparkles', label: 'Beleza', Icon: Sparkles },
  { key: 'graduation-cap', label: 'Estudos', Icon: GraduationCap },
  { key: 'book-open', label: 'Livro', Icon: BookOpen },
  { key: 'gamepad-2', label: 'Jogos', Icon: Gamepad2 },
  { key: 'tv', label: 'TV e streaming', Icon: Tv },
  { key: 'music', label: 'Música', Icon: Music },
  { key: 'shirt', label: 'Roupa', Icon: Shirt },
  { key: 'paw-print', label: 'Animal de estimação', Icon: PawPrint },
  { key: 'baby', label: 'Bebê', Icon: Baby },
  { key: 'gift', label: 'Presente', Icon: Gift },
  { key: 'hand-heart', label: 'Doação', Icon: HandHeart },
  { key: 'plane', label: 'Avião', Icon: Plane },
  { key: 'landmark', label: 'Governo ou banco', Icon: Landmark },
  { key: 'percent', label: 'Juros', Icon: Percent },
  { key: 'briefcase', label: 'Trabalho', Icon: Briefcase },
  { key: 'calendar-check', label: 'Calendário', Icon: CalendarCheck },
  { key: 'coins', label: 'Moedas', Icon: Coins },
  { key: 'piggy-bank', label: 'Cofrinho', Icon: PiggyBank },
  { key: 'laptop', label: 'Computador', Icon: Laptop },
  { key: 'rotate-ccw', label: 'Devolução', Icon: RotateCcw },
  { key: 'store', label: 'Loja', Icon: Store },
  { key: 'trending-up', label: 'Crescimento', Icon: TrendingUp },
  { key: 'ellipsis', label: 'Outros', Icon: Ellipsis },
]

const byKey = new Map(categoryIcons.map((i) => [i.key, i.Icon]))
export const isKnownIcon = (key: string) => byKey.has(key)
/** Ícone desconhecido (ex.: escolhido em uma versão mais nova do app) cai na etiqueta. */
export const iconOf = (key: string): LucideIcon => byKey.get(key) ?? Tag

/** Cores por tema em index.css. Sem verde nem vermelho: eles são reservados ao dinheiro. */
export const categoryColors: Record<string, { label: string; text: string; bg: string }> = {
  blue: { label: 'Azul', text: 'text-cat-blue', bg: 'bg-cat-blue' },
  cyan: { label: 'Ciano', text: 'text-cat-cyan', bg: 'bg-cat-cyan' },
  indigo: { label: 'Índigo', text: 'text-cat-indigo', bg: 'bg-cat-indigo' },
  violet: { label: 'Violeta', text: 'text-cat-violet', bg: 'bg-cat-violet' },
  pink: { label: 'Rosa', text: 'text-cat-pink', bg: 'bg-cat-pink' },
  amber: { label: 'Âmbar', text: 'text-cat-amber', bg: 'bg-cat-amber' },
  brown: { label: 'Marrom', text: 'text-cat-brown', bg: 'bg-cat-brown' },
  slate: { label: 'Cinza', text: 'text-cat-slate', bg: 'bg-cat-slate' },
}
export const colorTextOf = (key: string) => (categoryColors[key] ?? categoryColors.slate!).text
