import { CategorizationRule, TransactionType } from '../types/finance';

function normalizeMatchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function findMatchingCategorizationRule(
  description: string,
  rules?: CategorizationRule[],
  preferredType?: TransactionType
): CategorizationRule | null {
  if (!Array.isArray(rules) || rules.length === 0) return null;
  const normalizedDesc = normalizeMatchText(description);
  if (!normalizedDesc) return null;

  const activeRules = rules.filter((r) => r.enabled && r.keyword.trim().length > 0);
  const matchesRule = (rule: CategorizationRule) => {
    const needle = normalizeMatchText(rule.keyword);
    if (!needle) return false;
    return rule.matchType === 'startsWith'
      ? normalizedDesc.startsWith(needle)
      : normalizedDesc.includes(needle);
  };

  if (preferredType) {
    const typedMatch = activeRules.find(
      (r) => r.type === preferredType && matchesRule(r)
    );
    if (typedMatch) return typedMatch;
  }

  return activeRules.find(matchesRule) ?? null;
}
