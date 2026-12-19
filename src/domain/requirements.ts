import { createDomainId, type Id, type Requirement } from "./types.js";

/**
 * Deterministic checklist extraction from bulleted or numbered instructions.
 * Never invents semantic matches — every item starts unlinked until mapped by the user.
 */
export function extractRequirementsFromText(instructions: string): Requirement[] {
  const lines = instructions.split(/\r?\n/);
  const requirements: Requirement[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const bulletMatch = trimmed.match(/^(?:[-*•+]|\d+[.)]|\[[ xX]?\])\s+(.+)$/);
    if (!bulletMatch) continue;

    const label = bulletMatch[1].trim().replace(/[.]+$/, "");
    if (label.length < 3) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    // Simple explicit numeric count detection (e.g. "2 screenshots", "3 photos")
    const countMatch = label.match(/^(\d+)\s+/);
    const minimumCount = countMatch ? Math.max(1, parseInt(countMatch[1], 10)) : 1;

    requirements.push({
      id: createDomainId("req"),
      label,
      minimumCount,
      linkedItemIds: [],
      checkMode: minimumCount > 1 ? "count" : "presence",
      sourcePhrase: trimmed,
    });
  }

  return requirements;
}

export function addManualRequirement(
  existing: Requirement[],
  label: string,
  minimumCount = 1,
): Requirement[] {
  const trimmed = label.trim();
  if (!trimmed) return existing;
  return [
    ...existing,
    {
      id: createDomainId("req"),
      label: trimmed,
      minimumCount: Math.max(1, minimumCount),
      linkedItemIds: [],
      checkMode: minimumCount > 1 ? "count" : "presence",
    },
  ];
}

export function linkItemToRequirement(
  requirements: Requirement[],
  requirementId: Id,
  itemId: Id,
): Requirement[] {
  return requirements.map((r) => {
    if (r.id !== requirementId) return r;
    if (r.linkedItemIds.includes(itemId)) return r;
    return { ...r, linkedItemIds: [...r.linkedItemIds, itemId] };
  });
}

export function isRequirementSatisfied(req: Requirement, availableIds: Set<Id>): boolean {
  const present = req.linkedItemIds.filter((id) => availableIds.has(id));
  return present.length >= req.minimumCount;
}
