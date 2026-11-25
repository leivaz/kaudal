import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { CustomCategory, TransactionType } from '../types/finance';
import {
  BUILTIN_EXPENSE_CATEGORIES,
  BUILTIN_INCOME_CATEGORIES,
  CUSTOM_CATEGORY_COLORS,
  CUSTOM_CATEGORY_ICON_OPTIONS,
  getCategoryVisual,
} from '../utils/categoryVisuals';

interface CustomCategoriesModalProps {
  customCategories: CustomCategory[];
  onSave: (next: CustomCategory[]) => void;
  onClose: () => void;
}

const MAX_CUSTOM_CATEGORIES = 40;

export const CustomCategoriesModal: React.FC<CustomCategoriesModalProps> = ({
  customCategories,
  onSave,
  onClose,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<TransactionType>('expense');
  const [name, setName] = useState('');
  const [color, setColor] = useState(CUSTOM_CATEGORY_COLORS[0]);
  const [iconKey, setIconKey] = useState(CUSTOM_CATEGORY_ICON_OPTIONS[0].key);
  const [bucket, setBucket] = useState<'needs' | 'wants'>('wants');
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const builtinNamesLower = useMemo(
    () =>
      new Set(
        [...BUILTIN_EXPENSE_CATEGORIES, ...BUILTIN_INCOME_CATEGORIES].map((c) =>
          c.trim().toLowerCase()
        )
      ),
    []
  );

  const resetForm = () => {
    setEditingId(null);
    setType('expense');
    setName('');
    setColor(CUSTOM_CATEGORY_COLORS[0]);
    setIconKey(CUSTOM_CATEGORY_ICON_OPTIONS[0].key);
    setBucket('wants');
    setError('');
  };

  const handleStartEdit = (cat: CustomCategory) => {
    setEditingId(cat.id);
    setType(cat.type);
    setName(cat.name);
    setColor(cat.color || CUSTOM_CATEGORY_COLORS[0]);
    setIconKey(cat.iconKey || CUSTOM_CATEGORY_ICON_OPTIONS[0].key);
    setBucket(cat.rule503020Bucket ?? 'wants');
    setError('');
    setConfirmDeleteId(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) {
      setError('Escribe un nombre para la categoría.');
      return;
    }

    const lower = cleanName.toLowerCase();
    if (builtinNamesLower.has(lower)) {
      setError('Ese nombre ya existe en las categorías integradas.');
      return;
    }

    const duplicate = customCategories.some(
      (c) =>
        c.id !== editingId &&
        c.type === type &&
        c.name.trim().toLowerCase() === lower
    );
    if (duplicate) {
      setError('Ya tienes una categoría personalizada con ese nombre.');
      return;
    }

    if (!editingId && customCategories.length >= MAX_CUSTOM_CATEGORIES) {
      setError(`Alcanzaste el límite de ${MAX_CUSTOM_CATEGORIES} categorías.`);
      return;
    }

    const entry: CustomCategory = {
      id: editingId ?? `cat-${Date.now()}`,
      name: cleanName,
      type,
      color,
      iconKey,
      ...(type === 'expense' ? { rule503020Bucket: bucket } : {}),
    };

    const next = editingId
      ? customCategories.map((c) => (c.id === editingId ? entry : c))
      : [entry, ...customCategories];

    onSave(next.slice(0, MAX_CUSTOM_CATEGORIES));
    resetForm();
  };

  const handleDelete = (id: string) => {
    onSave(customCategories.filter((c) => c.id !== id));
    if (editingId === id) {
      resetForm();
    }
    setConfirmDeleteId(null);
  };

  const expenseCustoms = customCategories.filter((c) => c.type === 'expense');
  const incomeCustoms = customCategories.filter((c) => c.type === 'income');

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Tag className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Categorías Personalizadas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Crea categorías con icono, color y clasificación para tus reportes ({customCategories.length}/{MAX_CUSTOM_CATEGORIES}).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {editingId ? 'Editar categoría' : 'Nueva categoría'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Cancelar edición
                </button>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-[#0E1525]">
                <button
                  type="button"
                  onClick={() => {
                    setType('expense');
                    setError('');
                  }}
                  className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                    type === 'expense'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Gasto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('income');
                    setError('');
                  }}
                  className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                    type === 'income'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Ingreso
                </button>
              </div>

              <input
                type="text"
                maxLength={40}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                placeholder="Ej. Mascotas, Freelance, Gimnasio"
                className="h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:outline-none sm:col-span-2 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                required
              />
            </div>

            {type === 'expense' && (
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Clasificación en Balance 50 / 30 / 20
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBucket('needs')}
                    className={`h-11 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      bucket === 'needs'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-300'
                    }`}
                  >
                    Necesidad (50%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBucket('wants')}
                    className={`h-11 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      bucket === 'wants'
                        ? 'border-pink-500 bg-pink-50 text-pink-700 dark:border-pink-400 dark:bg-pink-950/50 dark:text-pink-300'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-300'
                    }`}
                  >
                    Estilo de vida (30%)
                  </button>
                </div>
              </div>
            )}

            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Color
              </div>
              <div className="flex flex-wrap gap-2">
                {CUSTOM_CATEGORY_COLORS.map((swatch) => {
                  const selected = color === swatch;
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform ${
                        selected
                          ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-[#151F34]'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch }}
                      aria-label={`Color ${swatch}`}
                    >
                      {selected && <Check className="h-4 w-4 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Icono
              </div>
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
                {CUSTOM_CATEGORY_ICON_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = iconKey === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setIconKey(opt.key)}
                      title={opt.label}
                      className={`flex h-11 items-center justify-center rounded-xl border transition-all ${
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-400 dark:bg-indigo-500'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-300'
                      }`}
                      aria-label={opt.label}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 sm:w-auto dark:bg-indigo-500"
            >
              {editingId ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Guardar cambios</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>Agregar categoría</span>
                </>
              )}
            </button>
          </form>

          {/* Custom categories list */}
          <div className="space-y-4">
            {[
              { title: 'Tus categorías de Gastos', items: expenseCustoms },
              { title: 'Tus categorías de Ingresos', items: incomeCustoms },
            ].map((section) => (
              <div key={section.title}>
                <h3 className="mb-2 text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                  {section.title} ({section.items.length})
                </h3>
                {section.items.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-400 dark:border-slate-800">
                    Sin categorías personalizadas en esta sección.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                    {section.items.map((cat) => {
                      const visual = getCategoryVisual(
                        cat.name,
                        0,
                        customCategories
                      );
                      const Icon = visual.icon;
                      const isConfirming = confirmDeleteId === cat.id;

                      return (
                        <div
                          key={cat.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
                              style={{ backgroundColor: visual.color }}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                                {cat.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {cat.type === 'expense'
                                  ? cat.rule503020Bucket === 'needs'
                                    ? 'Gasto · Necesidad (50%)'
                                    : 'Gasto · Estilo de vida (30%)'
                                  : 'Ingreso'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(cat.id)}
                                  className="h-9 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-700"
                                >
                                  Eliminar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                >
                                  Cancelar
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(cat)}
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300"
                                  aria-label={`Editar ${cat.name}`}
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(cat.id)}
                                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
                                  aria-label={`Eliminar ${cat.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 text-xs dark:border-slate-800 dark:bg-[#151F34]/40">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              Categorías integradas en Kaudal
            </div>
            <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
              Gastos: {BUILTIN_EXPENSE_CATEGORIES.join(' · ')}
            </p>
            <p className="mt-1 leading-relaxed text-slate-500 dark:text-slate-400">
              Ingresos: {BUILTIN_INCOME_CATEGORIES.join(' · ')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
