import React from 'react';
import {
  ArrowLeftRight,
  Briefcase,
  Car,
  Coffee,
  Coins,
  CreditCard,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Plane,
  Receipt,
  Repeat,
  Shield,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Utensils,
  Zap,
} from 'lucide-react';
import { CustomCategory } from '../types/finance';

export interface CategoryVisual {
  color: string;
  bgClass: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const BUILTIN_INCOME_CATEGORIES: string[] = [
  'Salario y Honorarios',
  'Inversiones y Dividendos',
  'Cobro de Préstamos',
  'Otros Ingresos',
];

export const BUILTIN_EXPENSE_CATEGORIES: string[] = [
  'Vivienda y Servicios',
  'Alimentación',
  'Transporte',
  'Pago de Préstamos',
  'Salud y Seguros',
  'Operación y Negocio',
  'Ocio y Educación',
  'Suscripciones',
  'Otros Gastos',
];

export const CUSTOM_CATEGORY_ICON_OPTIONS: {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'shopping', label: 'Compras', icon: ShoppingBag },
  { key: 'utensils', label: 'Comida', icon: Utensils },
  { key: 'coffee', label: 'Café', icon: Coffee },
  { key: 'car', label: 'Transporte', icon: Car },
  { key: 'home', label: 'Hogar', icon: Home },
  { key: 'heart', label: 'Salud', icon: HeartPulse },
  { key: 'briefcase', label: 'Trabajo', icon: Briefcase },
  { key: 'graduation', label: 'Educación', icon: GraduationCap },
  { key: 'plane', label: 'Viajes', icon: Plane },
  { key: 'gift', label: 'Regalos', icon: Gift },
  { key: 'zap', label: 'Servicios', icon: Zap },
  { key: 'coins', label: 'Ingresos', icon: Coins },
  { key: 'trending', label: 'Inversión', icon: TrendingUp },
  { key: 'repeat', label: 'Recurrente', icon: Repeat },
  { key: 'landmark', label: 'Banco', icon: Landmark },
  { key: 'shield', label: 'Seguros', icon: Shield },
  { key: 'sparkles', label: 'Ocio', icon: Sparkles },
  { key: 'receipt', label: 'Recibo', icon: Receipt },
];

export const CUSTOM_CATEGORY_COLORS: string[] = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#14B8A6',
  '#F59E0B',
  '#F43F5E',
  '#EC4899',
  '#8B5CF6',
  '#6366F1',
  '#64748B',
];

const ICON_BY_KEY = new Map(
  CUSTOM_CATEGORY_ICON_OPTIONS.map((item) => [item.key, item.icon])
);

const CATEGORY_MAP: Record<string, CategoryVisual> = {
  'Salario y Honorarios': {
    color: '#10B981',
    bgClass: 'bg-emerald-500 text-white',
    icon: Briefcase,
  },
  'Inversiones y Dividendos': {
    color: '#06B6D4',
    bgClass: 'bg-cyan-500 text-white',
    icon: TrendingUp,
  },
  'Cobro de Préstamos': {
    color: '#22C55E',
    bgClass: 'bg-green-500 text-white',
    icon: Landmark,
  },
  'Otros Ingresos': {
    color: '#3B82F6',
    bgClass: 'bg-blue-500 text-white',
    icon: Coins,
  },
  'Vivienda y Servicios': {
    color: '#EC4899',
    bgClass: 'bg-pink-500 text-white',
    icon: Home,
  },
  Alimentación: {
    color: '#0EA5E9',
    bgClass: 'bg-sky-500 text-white',
    icon: Utensils,
  },
  Transporte: {
    color: '#14B8A6',
    bgClass: 'bg-teal-500 text-white',
    icon: Car,
  },
  'Pago de Préstamos': {
    color: '#F59E0B',
    bgClass: 'bg-amber-500 text-white',
    icon: CreditCard,
  },
  'Préstamos Otorgados': {
    color: '#6366F1',
    bgClass: 'bg-indigo-500 text-white',
    icon: Landmark,
  },
  'Préstamos Recibidos': {
    color: '#10B981',
    bgClass: 'bg-emerald-500 text-white',
    icon: Landmark,
  },
  'Salud y Seguros': {
    color: '#EF4444',
    bgClass: 'bg-rose-500 text-white',
    icon: HeartPulse,
  },
  'Operación y Negocio': {
    color: '#6366F1',
    bgClass: 'bg-indigo-500 text-white',
    icon: Briefcase,
  },
  'Ocio y Educación': {
    color: '#A855F7',
    bgClass: 'bg-purple-500 text-white',
    icon: Sparkles,
  },
  Suscripciones: {
    color: '#8B5CF6',
    bgClass: 'bg-violet-500 text-white',
    icon: Repeat,
  },
  'Transferencia entre cuentas': {
    color: '#6366F1',
    bgClass: 'bg-indigo-500 text-white',
    icon: ArrowLeftRight,
  },
  'Otros Gastos': {
    color: '#64748B',
    bgClass: 'bg-slate-500 text-white',
    icon: ShoppingBag,
  },
};

const FALLBACK_COLORS = [
  { color: '#22C55E', bgClass: 'bg-green-500 text-white' },
  { color: '#0EA5E9', bgClass: 'bg-sky-500 text-white' },
  { color: '#F59E0B', bgClass: 'bg-amber-500 text-white' },
  { color: '#EC4899', bgClass: 'bg-pink-500 text-white' },
  { color: '#6366F1', bgClass: 'bg-indigo-500 text-white' },
  { color: '#A855F7', bgClass: 'bg-purple-500 text-white' },
];

export function getIncomeCategories(customCategories?: CustomCategory[]): string[] {
  const custom = (customCategories ?? [])
    .filter((c) => c.type === 'income' && c.name.trim())
    .map((c) => c.name.trim());
  return Array.from(new Set([...BUILTIN_INCOME_CATEGORIES, ...custom]));
}

export function getExpenseCategories(customCategories?: CustomCategory[]): string[] {
  const custom = (customCategories ?? [])
    .filter((c) => c.type === 'expense' && c.name.trim())
    .map((c) => c.name.trim());
  const baseWithoutOther = BUILTIN_EXPENSE_CATEGORIES.filter(
    (c) => c !== 'Otros Gastos'
  );
  return Array.from(new Set([...baseWithoutOther, ...custom, 'Otros Gastos']));
}

export function getCategoryVisual(
  label: string,
  indexFallback = 0,
  customCategories?: CustomCategory[]
): CategoryVisual {
  const normalized = label.trim().toLowerCase();
  if (customCategories && customCategories.length > 0) {
    const customMatch = customCategories.find(
      (c) => c.name.trim().toLowerCase() === normalized
    );
    if (customMatch) {
      return {
        color: customMatch.color || '#4F46E5',
        bgClass: 'bg-indigo-500 text-white',
        icon: (customMatch.iconKey && ICON_BY_KEY.get(customMatch.iconKey)) || Receipt,
      };
    }
  }

  const exact = CATEGORY_MAP[label];
  if (exact) return exact;

  const palette = FALLBACK_COLORS[indexFallback % FALLBACK_COLORS.length];
  return {
    color: palette.color,
    bgClass: palette.bgClass,
    icon: Receipt,
  };
}
