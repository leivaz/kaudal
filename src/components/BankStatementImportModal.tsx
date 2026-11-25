import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckSquare,
  FileSpreadsheet,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  CategorizationRule,
  CurrencyCode,
  CustomCategory,
  FinancialAccount,
  Transaction,
  TransactionCategory,
  TransactionType,
} from '../types/finance';
import {
  getExpenseCategories,
  getIncomeCategories,
} from '../utils/categoryVisuals';
import { findMatchingCategorizationRule } from '../utils/categorizationRules';
import { formatCurrency, formatDateShort, getAccountCurrency, roundMoney } from '../utils/financeMath';

interface BankStatementImportModalProps {
  accounts: FinancialAccount[];
  existingTransactions: Transaction[];
  baseCurrency: CurrencyCode;
  customCategories?: CustomCategory[];
  categorizationRules?: CategorizationRule[];
  onImport: (accountId: string, transactions: Transaction[]) => Promise<void> | void;
  onClose: () => void;
}

interface ParsedCsvRow {
  rowIndex: number;
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  matchedRuleKeyword?: string;
  isDuplicate: boolean;
  included: boolean;
}

// Categorías dinámicas obtenidas vía getIncomeCategories/getExpenseCategories

const MONTH_MAP: Record<string, number> = {
  ene: 1,
  jan: 1,
  enero: 1,
  january: 1,
  feb: 2,
  febrero: 2,
  february: 2,
  mar: 3,
  marzo: 3,
  march: 3,
  abr: 4,
  apr: 4,
  abril: 4,
  april: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  june: 6,
  jul: 7,
  julio: 7,
  july: 7,
  ago: 8,
  aug: 8,
  agosto: 8,
  august: 8,
  sep: 9,
  set: 9,
  sept: 9,
  septiembre: 9,
  september: 9,
  oct: 10,
  octubre: 10,
  october: 10,
  nov: 11,
  noviembre: 11,
  november: 11,
  dic: 12,
  dec: 12,
  diciembre: 12,
  december: 12,
};

function stripBom(str: string): string {
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

function detectDelimiter(sampleLines: string[]): string {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let maxScore = 0;
  for (const delim of candidates) {
    const score = sampleLines
      .slice(0, 25)
      .reduce((max, line) => Math.max(max, line.split(delim).length - 1), 0);
    if (score > maxScore) {
      maxScore = score;
      best = delim;
    }
  }
  return best;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseFlexibleDate(raw: string): string | null {
  const clean = raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, '')
    .trim();
  if (!clean) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MMM/YYYY, DD-MMM-YYYY, DD MMM YYYY or DD/MMM/YY (e.g. 19/NOV/2026)
  const textMonthMatch = clean.match(
    /^(\d{1,2})[-/\s.]([A-Za-zÁÉÍÓÚáéíóúñÑ]{3,10})[-/\s.](\d{2,4})$/
  );
  if (textMonthMatch) {
    const d = Number(textMonthMatch[1]);
    const monthKey = textMonthMatch[2]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    const m = MONTH_MAP[monthKey];
    let y = Number(textMonthMatch[3]);
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  const dmyMatch = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;

    // Default DD/MM, fallback to MM/DD if second > 12
    let d = first;
    let m = second;
    if (second > 12 && first <= 12) {
      m = first;
      d = second;
    }
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

function parseFlexibleAmount(raw: string): number | null {
  let clean = raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/(?:US\$|C\$|S\/\.?|Bs\.?|USD|EUR|MXN|PEN|ARS|NIO|[$€£¥₡₲]|\s)/gi, '');
  if (!clean || clean === '-' || clean === '--') return null;

  // Handle parentheses as negative: (120.50)
  let negative = false;
  if (clean.startsWith('(') && clean.endsWith(')')) {
    negative = true;
    clean = clean.slice(1, -1);
  }
  if (clean.startsWith('-')) {
    negative = true;
    clean = clean.slice(1);
  } else if (clean.startsWith('+')) {
    clean = clean.slice(1);
  }

  // Determine whether comma or dot is decimal separator
  const lastComma = clean.lastIndexOf(',');
  const lastDot = clean.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // 1.234,56
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      // 1,234.56
      clean = clean.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const afterComma = clean.slice(lastComma + 1);
    if (afterComma.length <= 2) {
      clean = clean.replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  }

  clean = clean.replace(/[^0-9.]/g, '');
  if (!clean) return null;
  const num = parseFloat(clean);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

function normalizeHeader(cell: string): string {
  return cell
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function detectHeaderRowIndex(matrix: string[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const scanLimit = Math.min(35, matrix.length);

  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r];
    if (!row || row.length < 2) continue;
    const norm = row.map(normalizeHeader);

    let score = 0;
    const dateIdx = norm.findIndex((h) => /^(fecha|date|f\.?\s*oper|dia|fecha\s+mov)/.test(h));
    if (dateIdx >= 0) score += 4;
    else if (norm.some((h) => /fecha|date/.test(h))) score += 1;

    if (norm.some((h) => /desc|concepto|detalle|comercio|movimiento|glosa/.test(h))) {
      score += 3;
    }

    let moneyCols = 0;
    for (const h of norm) {
      if (/(debito|cargo|salida|egreso|retiro|credito|abono|ingreso|deposito|monto|importe|valor|amount|saldo)/.test(h)) {
        moneyCols += 1;
      }
    }
    score += Math.min(6, moneyCols * 2);

    // Strong bonus if the very next row actually has a parseable date in dateIdx
    if (dateIdx >= 0 && r + 1 < matrix.length && parseFlexibleDate(matrix[r + 1]?.[dateIdx] ?? '')) {
      score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  return bestScore >= 4 ? bestIdx : 0;
}

function detectSplitRolesFromBalance(params: {
  dataRows: string[][];
  dateCol: number;
  colA: number;
  colB: number;
  saldoCol: number;
}): { expenseCol: number; incomeCol: number; swappedFromLabels: boolean } {
  const { dataRows, dateCol, colA, colB, saldoCol } = params;
  if (saldoCol < 0 || colA === colB) {
    return { expenseCol: colA, incomeCol: colB, swappedFromLabels: false };
  }

  const validSamples: { date: string; a: number; b: number; saldo: number }[] = [];
  for (let i = 0; i < Math.min(dataRows.length, 60); i++) {
    const row = dataRows[i];
    const date = parseFlexibleDate(row[dateCol] ?? '');
    const saldo = parseFlexibleAmount(row[saldoCol] ?? '');
    if (!date || saldo === null) continue;
    const a = Math.abs(parseFlexibleAmount(row[colA] ?? '') ?? 0);
    const b = Math.abs(parseFlexibleAmount(row[colB] ?? '') ?? 0);
    validSamples.push({ date, a, b, saldo });
  }

  if (validSamples.length < 2) {
    return { expenseCol: colA, incomeCol: colB, swappedFromLabels: false };
  }

  // Determine order: newest-first (descending) vs oldest-first (ascending)
  const isDescending = validSamples[0].date >= validSamples[validSamples.length - 1].date;

  let colAIsIncomeVotes = 0;
  let colAIsExpenseVotes = 0;

  for (let i = 0; i < validSamples.length - 1; i++) {
    const curr = isDescending ? validSamples[i] : validSamples[i + 1];
    const prev = isDescending ? validSamples[i + 1] : validSamples[i];
    const delta = roundMoney(curr.saldo - prev.saldo);

    if (curr.a > 0 && curr.b === 0) {
      if (Math.abs(delta - curr.a) < 0.05) colAIsIncomeVotes++;
      else if (Math.abs(delta + curr.a) < 0.05) colAIsExpenseVotes++;
    } else if (curr.b > 0 && curr.a === 0) {
      if (Math.abs(delta + curr.b) < 0.05) colAIsIncomeVotes++;
      else if (Math.abs(delta - curr.b) < 0.05) colAIsExpenseVotes++;
    }
  }

  if (colAIsIncomeVotes > colAIsExpenseVotes && colAIsIncomeVotes >= 2) {
    return { expenseCol: colB, incomeCol: colA, swappedFromLabels: true };
  }
  return { expenseCol: colA, incomeCol: colB, swappedFromLabels: false };
}

function autoCategorize(desc: string, type: TransactionType): TransactionCategory {
  const q = desc.toLowerCase();
  if (type === 'income') {
    if (/nomina|salario|sueldo|payroll|quincena|\biq\b|\biiq\b|honorario|pago cliente/.test(q)) {
      return 'Salario y Honorarios';
    }
    if (/dividendo|interes|rendimiento|plazo fijo|inversion/.test(q)) {
      return 'Inversiones y Dividendos';
    }
    if (/prestamo|abono|reembolso/.test(q)) {
      return 'Cobro de Préstamos';
    }
    return 'Otros Ingresos';
  }

  if (/uber|didi|cabify|taxi|gasolina|combust|peaje|metro|bus|transporte|parking|uno |esso|bomba|estacion/.test(q)) {
    return 'Transporte';
  }
  if (/super|mercado|walmart|carrefour|lider|exito|jumbo|oxxo|restaurant|cafe|comida|comedor|cafetin|cocina|pulperia|coffee|burger|pizza|rappi|pedidosya|ubereats|starbucks|almuerzo|snow king|choco museo/.test(q)) {
    return 'Alimentación';
  }
  if (/netflix|spotify|disney|hbo|youtube|icloud|apple|google|prime|chatgpt|suscrip|\byt\b/.test(q)) {
    return 'Suscripciones';
  }
  if (/alquiler|arriendo|renta|luz|agua|electric|internet|fibra|telefono|celular|claro|tigo|movistar|gas|condominio/.test(q)) {
    return 'Vivienda y Servicios';
  }
  if (/farmacia|clinic|hospital|medic|doctor|cita dr|optica|seguro|eps|salud|odont/.test(q)) {
    return 'Salud y Seguros';
  }
  if (/cine|cinemas|teatro|udemy|curso|libro|universidad|\buni\b|colegio|gym|gimnasio|viaje|hotel/.test(q)) {
    return 'Ocio y Educación';
  }
  if (/prestamo|cuota|banco|credito/.test(q)) {
    return 'Pago de Préstamos';
  }
  return 'Otros Gastos';
}

export const BankStatementImportModal: React.FC<BankStatementImportModalProps> = ({
  accounts,
  existingTransactions,
  baseCurrency,
  customCategories,
  categorizationRules,
  onImport,
  onClose,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [rawLines, setRawLines] = useState<string[][]>([]);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [hasHeader, setHasHeader] = useState(true);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [balanceAutoSwappedHint, setBalanceAutoSwappedHint] = useState(false);

  const [dateCol, setDateCol] = useState(0);
  const [descCol, setDescCol] = useState(1);
  const [amountMode, setAmountMode] = useState<'single' | 'split'>('single');
  const [amountCol, setAmountCol] = useState(2);
  const [expenseCol, setExpenseCol] = useState(2);
  const [incomeCol, setIncomeCol] = useState(3);
  const [invertSign, setInvertSign] = useState(false);

  const [rowOverrides, setRowOverrides] = useState<
    Record<
      number,
      {
        included?: boolean;
        category?: TransactionCategory;
        type?: TransactionType;
      }
    >
  >({});
  const [saving, setSaving] = useState(false);

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const targetCurrency = getAccountCurrency(selectedAccount, baseCurrency);

  const headers = useMemo(() => {
    if (rawLines.length === 0) return [];
    const headerRow = rawLines[headerRowIndex] ?? rawLines[0] ?? [];
    const colCount = Math.max(
      headerRow.length,
      ...rawLines.slice(headerRowIndex, headerRowIndex + 12).map((r) => r.length)
    );
    return Array.from({ length: colCount }, (_, idx) =>
      hasHeader && headerRow[idx] ? headerRow[idx] : `Columna ${idx + 1}`
    );
  }, [rawLines, headerRowIndex, hasHeader]);

  const handleFileSelected = async (file: File) => {
    setParseError(null);
    setRowOverrides({});
    setBalanceAutoSwappedHint(false);
    try {
      const text = stripBom(await file.text());
      const nonEmpty = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      if (nonEmpty.length === 0) {
        setParseError('El archivo CSV está vacío.');
        return;
      }
      const delim = detectDelimiter(nonEmpty);
      const matrix = nonEmpty.map((line) => splitCsvLine(line, delim));
      const detectedHeaderIdx = detectHeaderRowIndex(matrix);

      setRawLines(matrix);
      setHeaderRowIndex(detectedHeaderIdx);
      setHasHeader(true);
      setFileName(file.name);

      // Auto-guess columns from detected header row
      const headerRow = (matrix[detectedHeaderIdx] ?? matrix[0]).map(normalizeHeader);
      const guessedDate = headerRow.findIndex((h) =>
        /fecha|date|dia|f\.?\s*oper/.test(h)
      );
      const guessedDesc = headerRow.findIndex((h) =>
        /desc|concepto|detalle|comercio|movimiento|glosa|referencia/.test(h)
      );
      const guessedDebit = headerRow.findIndex((h) =>
        /cargo|debito|salida|egreso|retiro/.test(h)
      );
      const guessedCredit = headerRow.findIndex((h) =>
        /abono|credito|ingreso|deposito/.test(h)
      );
      const guessedSaldo = headerRow.findIndex((h) =>
        /saldo|balance/.test(h)
      );
      const guessedAmt = headerRow.findIndex((h) =>
        /monto|importe|valor|amount/.test(h)
      );

      const finalDateCol = guessedDate >= 0 ? guessedDate : 0;
      const finalDescCol =
        guessedDesc >= 0 ? guessedDesc : headerRow.length > 1 ? 1 : 0;

      setDateCol(finalDateCol);
      setDescCol(finalDescCol);

      if (guessedDebit >= 0 && guessedCredit >= 0) {
        setAmountMode('split');
        const dataSlice = matrix.slice(detectedHeaderIdx + 1);
        const {
          expenseCol: expCol,
          incomeCol: incCol,
          swappedFromLabels,
        } = detectSplitRolesFromBalance({
          dataRows: dataSlice,
          dateCol: finalDateCol,
          colA: guessedDebit,
          colB: guessedCredit,
          saldoCol: guessedSaldo,
        });
        setExpenseCol(expCol);
        setIncomeCol(incCol);
        setBalanceAutoSwappedHint(swappedFromLabels);
      } else {
        setAmountMode('single');
        setAmountCol(
          guessedAmt >= 0
            ? guessedAmt
            : guessedSaldo >= 0
            ? guessedSaldo
            : Math.min(2, headerRow.length - 1)
        );
      }
    } catch {
      setParseError('No se pudo leer el archivo. Exporta tu extracto como CSV.');
    }
  };

  const parsedRows: ParsedCsvRow[] = useMemo(() => {
    if (rawLines.length === 0) return [];
    const startIdx = hasHeader ? headerRowIndex + 1 : headerRowIndex;
    const dataRows = rawLines.slice(startIdx);
    const rows: ParsedCsvRow[] = [];

    dataRows.forEach((cols, idx) => {
      const parsedDate = parseFlexibleDate(cols[dateCol] ?? '');
      if (!parsedDate) return;

      const rawDesc = (cols[descCol] ?? '').replace(/^['"]|['"]$/g, '').trim();
      const description = (rawDesc || 'Movimiento importado')
        .replace(/\s{2,}/g, ' ')
        .slice(0, 140);

      let signedAmt: number | null = null;
      if (amountMode === 'single') {
        signedAmt = parseFlexibleAmount(cols[amountCol] ?? '');
        if (signedAmt !== null && invertSign) signedAmt = -signedAmt;
      } else {
        const expVal = Math.abs(parseFlexibleAmount(cols[expenseCol] ?? '') ?? 0);
        const incVal = Math.abs(parseFlexibleAmount(cols[incomeCol] ?? '') ?? 0);
        if (incVal > 0 && expVal === 0) {
          signedAmt = incVal;
        } else if (expVal > 0 && incVal === 0) {
          signedAmt = -expVal;
        } else if (incVal > 0 && expVal > 0) {
          signedAmt = incVal >= expVal ? incVal : -expVal;
        }
      }

      if (signedAmt === null || Math.abs(signedAmt) < 0.01) return;

      const baseType: TransactionType = signedAmt >= 0 ? 'income' : 'expense';
      const absAmt = roundMoney(Math.abs(signedAmt));

      const isDuplicate = existingTransactions.some(
        (ex) =>
          ex.date === parsedDate &&
          Math.abs(ex.amount - absAmt) < 0.02 &&
          (ex.description.toLowerCase().includes(description.toLowerCase().slice(0, 10)) ||
            description.toLowerCase().includes(ex.description.toLowerCase().slice(0, 10)))
      );

      const override = rowOverrides[idx];
      const finalType = override?.type ?? baseType;
      const matchedRule = findMatchingCategorizationRule(
        description,
        categorizationRules,
        finalType
      );
      const finalCategory =
        override?.category ??
        matchedRule?.category ??
        autoCategorize(description, finalType);
      const included =
        override?.included !== undefined ? override.included : !isDuplicate;

      rows.push({
        rowIndex: idx,
        date: parsedDate,
        description,
        amount: absAmt,
        type: finalType,
        category: finalCategory,
        matchedRuleKeyword: !override?.category ? matchedRule?.keyword : undefined,
        isDuplicate,
        included,
      });
    });

    return rows;
  }, [
    rawLines,
    headerRowIndex,
    hasHeader,
    dateCol,
    descCol,
    amountMode,
    amountCol,
    expenseCol,
    incomeCol,
    invertSign,
    existingTransactions,
    rowOverrides,
    categorizationRules,
  ]);

  const selectedRows = useMemo(
    () => parsedRows.filter((r) => r.included),
    [parsedRows]
  );

  const netPreview = useMemo(
    () =>
      roundMoney(
        selectedRows.reduce(
          (s, r) => s + (r.type === 'income' ? r.amount : -r.amount),
          0
        )
      ),
    [selectedRows]
  );

  const toggleAll = (checked: boolean) => {
    const next: typeof rowOverrides = { ...rowOverrides };
    for (const r of parsedRows) {
      next[r.rowIndex] = { ...(next[r.rowIndex] ?? {}), included: checked };
    }
    setRowOverrides(next);
  };

  const swapExpenseIncomeCols = () => {
    const prevExp = expenseCol;
    setExpenseCol(incomeCol);
    setIncomeCol(prevExp);
    setBalanceAutoSwappedHint(false);
  };

  const handleConfirmImport = async () => {
    if (!accountId || selectedRows.length === 0 || saving) return;
    setSaving(true);
    try {
      const baseTs = Date.now();
      const txs: Transaction[] = selectedRows.map((row, i) => ({
        id: `tx-csv-${baseTs}-${i}`,
        date: row.date,
        description: row.description,
        amount: row.amount,
        type: row.type,
        category: row.category,
        accountId,
        currency: targetCurrency,
      }));
      await onImport(accountId, txs);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Importar Extracto Bancario (CSV)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Detecta encabezados del banco automáticamente, mapea columnas y evita duplicados.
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

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Cuenta destino
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              >
                {accounts.map((acc) => {
                  const curr = getAccountCurrency(acc, baseCurrency);
                  return (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({curr} · {formatCurrency(acc.balance, curr)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Archivo CSV del banco / Excel
              </label>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 px-4 text-xs font-bold text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-300"
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {fileName || 'Seleccionar archivo .CSV'}
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelected(f);
                }}
                className="hidden"
              />
            </div>
          </div>

          {parseError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {rawLines.length > 0 && (
            <>
              {/* Column Mapping */}
              <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Mapeo de columnas
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {rawLines.length > 1 && (
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <span>Fila inicio:</span>
                        <select
                          value={headerRowIndex}
                          onChange={(e) => setHeaderRowIndex(Number(e.target.value))}
                          className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                        >
                          {rawLines.slice(0, 35).map((r, idx) => (
                            <option key={idx} value={idx}>
                              Fila {idx + 1} ({(r[0] ?? '').slice(0, 14) || '…'})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={hasHeader}
                        onChange={(e) => setHasHeader(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <span>Es encabezado</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Columna Fecha
                    </label>
                    <select
                      value={dateCol}
                      onChange={(e) => setDateCol(Number(e.target.value))}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    >
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Columna Descripción
                    </label>
                    <select
                      value={descCol}
                      onChange={(e) => setDescCol(Number(e.target.value))}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    >
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Formato Monto
                    </label>
                    <select
                      value={amountMode}
                      onChange={(e) =>
                        setAmountMode(e.target.value as 'single' | 'split')
                      }
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    >
                      <option value="single">1 columna (con signo)</option>
                      <option value="split">2 columnas (Gasto / Ingreso)</option>
                    </select>
                  </div>

                  {amountMode === 'single' ? (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Columna Monto
                      </label>
                      <select
                        value={amountCol}
                        onChange={(e) => setAmountCol(Number(e.target.value))}
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                      >
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                          Col. Gasto (-)
                        </label>
                        <select
                          value={expenseCol}
                          onChange={(e) => setExpenseCol(Number(e.target.value))}
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                        >
                          {headers.map((h, i) => (
                            <option key={i} value={i}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Col. Ingreso (+)
                        </label>
                        <select
                          value={incomeCol}
                          onChange={(e) => setIncomeCol(Number(e.target.value))}
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                        >
                          {headers.map((h, i) => (
                            <option key={i} value={i}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {amountMode === 'single' ? (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={invertSign}
                      onChange={(e) => setInvertSign(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>Invertir signos (si tu banco marca los gastos como positivos)</span>
                  </label>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={swapExpenseIncomeCols}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Intercambiar columnas Gasto ↔ Ingreso</span>
                    </button>
                    {balanceAutoSwappedHint && (
                      <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                        Ajustado automáticamente según la variación del saldo del extracto.
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Preview List */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {parsedRows.length} filas válidas · {selectedRows.length} seleccionadas
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        toggleAll(selectedRows.length < parsedRows.length)
                      }
                      className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {selectedRows.length < parsedRows.length
                        ? 'Seleccionar todas'
                        : 'Deseleccionar todas'}
                    </button>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      netPreview >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    Impacto neto: {netPreview >= 0 ? '+' : ''}
                    {formatCurrency(netPreview, targetCurrency)}
                  </span>
                </div>

                {parsedRows.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400 dark:border-slate-800">
                    No se detectaron fechas y montos válidos con estas columnas. Prueba ajustando la fila de inicio o el mapeo.
                  </div>
                ) : (
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                    {parsedRows.map((row) => {
                      const cats =
                        row.type === 'income'
                          ? getIncomeCategories(customCategories)
                          : getExpenseCategories(customCategories);
                      return (
                        <div
                          key={row.rowIndex}
                          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs ${
                            row.included
                              ? 'bg-white dark:bg-[#0E1525]'
                              : 'bg-slate-50/70 opacity-60 dark:bg-[#0B1120]'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setRowOverrides((prev) => ({
                                  ...prev,
                                  [row.rowIndex]: {
                                    ...(prev[row.rowIndex] ?? {}),
                                    included: !row.included,
                                  },
                                }))
                              }
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                              aria-label="Incluir fila"
                            >
                              {row.included ? (
                                <CheckSquare className="h-4 w-4" />
                              ) : (
                                <Square className="h-4 w-4 text-slate-400" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold text-slate-900 dark:text-white">
                                {row.description}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDateShort(row.date)}
                                {row.isDuplicate ? ' · Posible duplicado' : ''}
                                {row.matchedRuleKeyword
                                  ? ` · Regla: ${row.matchedRuleKeyword}`
                                  : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <select
                              value={row.category}
                              onChange={(e) =>
                                setRowOverrides((prev) => ({
                                  ...prev,
                                  [row.rowIndex]: {
                                    ...(prev[row.rowIndex] ?? {}),
                                    category: e.target.value as TransactionCategory,
                                  },
                                }))
                              }
                              aria-label="Categoría"
                              className="h-8 max-w-[140px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                            >
                              {cats.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              title="Clic para cambiar entre ingreso y gasto"
                              onClick={() => {
                                const nextType: TransactionType =
                                  row.type === 'income' ? 'expense' : 'income';
                                const matchedRule = findMatchingCategorizationRule(
                                  row.description,
                                  categorizationRules,
                                  nextType
                                );
                                setRowOverrides((prev) => ({
                                  ...prev,
                                  [row.rowIndex]: {
                                    ...(prev[row.rowIndex] ?? {}),
                                    type: nextType,
                                    category:
                                      matchedRule?.category ??
                                      autoCategorize(row.description, nextType),
                                  },
                                }));
                              }}
                              className={`w-24 rounded-lg px-1.5 py-1 text-right font-mono font-bold tabular-nums transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${
                                row.type === 'income'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {row.type === 'income' ? '+' : '-'}
                              {formatCurrency(row.amount, targetCurrency)}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!accountId || selectedRows.length === 0 || saving}
            onClick={() => void handleConfirmImport()}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500"
          >
            <Check className="h-4 w-4" />
            <span>
              {saving
                ? 'Importando...'
                : `Importar ${selectedRows.length} movimientos`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
