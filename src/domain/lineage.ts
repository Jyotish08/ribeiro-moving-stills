import { createMoment, type CreateMomentInput } from "./moments.js";
import type { Id, Moment, Preparation, WorkspaceState } from "./types.js";

export interface LineageLinks {
  /** Direct source Moments that contributed to this Moment. */
  earlier: Moment[];
  /** Moments directly derived from this Moment. */
  derived: Moment[];
  /** Saved Preparations referencing this Moment (or its version family). */
  usedInPreparations: Preparation[];
}

export interface LineageGraph {
  byId: Map<Id, Moment>;
  parentsById: Map<Id, Id[]>;
  childrenById: Map<Id, Id[]>;
}

/**
 * Builds a cycle-safe multi-parent contribution graph over workspace Moments.
 */
export function buildLineageGraph(moments: Moment[]): LineageGraph {
  const byId = new Map<Id, Moment>();
  const parentsById = new Map<Id, Id[]>();
  const childrenById = new Map<Id, Id[]>();

  for (const m of moments) {
    byId.set(m.id, m);
    parentsById.set(m.id, []);
    childrenById.set(m.id, []);
  }

  for (const m of moments) {
    const uniqueParents = Array.from(new Set(m.parentMomentIds ?? [])).filter(
      (pid) => pid !== m.id && byId.has(pid),
    );
    parentsById.set(m.id, uniqueParents);
    for (const pid of uniqueParents) {
      const kids = childrenById.get(pid) ?? [];
      if (!kids.includes(m.id)) {
        kids.push(m.id);
      }
      childrenById.set(pid, kids);
    }
  }

  return { byId, parentsById, childrenById };
}

/**
 * Cycle-safe ancestor check: returns true if `candidateAncestorId` appears
 * anywhere upstream of `momentId`.
 */
export function isAncestorOf(
  moments: Moment[],
  momentId: Id,
  candidateAncestorId: Id,
): boolean {
  if (momentId === candidateAncestorId) return false;
  const graph = buildLineageGraph(moments);
  const visited = new Set<Id>();
  const stack: Id[] = [...(graph.parentsById.get(momentId) ?? [])];

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === candidateAncestorId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const parents = graph.parentsById.get(current) ?? [];
    for (const pid of parents) {
      if (!visited.has(pid)) stack.push(pid);
    }
  }
  return false;
}

/**
 * Returns direct Earlier (parent), Derived (child), and Used-in (Preparation) links
 * for a given Moment.
 */
export function getLineageLinks(state: WorkspaceState, momentId: Id): LineageLinks {
  const graph = buildLineageGraph(state.moments);
  const target = graph.byId.get(momentId);

  const earlier = (graph.parentsById.get(momentId) ?? [])
    .map((id) => graph.byId.get(id))
    .filter((m): m is Moment => Boolean(m));

  const derived = (graph.childrenById.get(momentId) ?? [])
    .map((id) => graph.byId.get(id))
    .filter((m): m is Moment => Boolean(m));

  const familyId = target?.versionFamilyId;
  const usedInPreparations = state.preparations.filter((p) =>
    p.items.some(
      (item) =>
        item.targetId === momentId ||
        (familyId && item.versionFamilyId === familyId),
    ),
  );

  return { earlier, derived, usedInPreparations };
}

/**
 * Returns all upstream ancestors in breadth-first order (closest first),
 * guarded against cycles.
 */
export function getAllEarlierMoments(moments: Moment[], momentId: Id): Moment[] {
  const graph = buildLineageGraph(moments);
  const visited = new Set<Id>([momentId]);
  const result: Moment[] = [];
  const queue: Id[] = [...(graph.parentsById.get(momentId) ?? [])];

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const moment = graph.byId.get(id);
    if (!moment) continue;
    result.push(moment);
    for (const pid of graph.parentsById.get(id) ?? []) {
      if (!visited.has(pid)) queue.push(pid);
    }
  }

  return result;
}

/**
 * Returns all downstream derived Moments in breadth-first order,
 * guarded against cycles.
 */
export function getAllDerivedMoments(moments: Moment[], momentId: Id): Moment[] {
  const graph = buildLineageGraph(moments);
  const visited = new Set<Id>([momentId]);
  const result: Moment[] = [];
  const queue: Id[] = [...(graph.childrenById.get(momentId) ?? [])];

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const moment = graph.byId.get(id);
    if (!moment) continue;
    result.push(moment);
    for (const cid of graph.childrenById.get(id) ?? []) {
      if (!visited.has(cid)) queue.push(cid);
    }
  }

  return result;
}

/**
 * Creates a new Moment combining multiple source Moments as parents
 * (multi-parent contribution graph).
 */
export function createMultiParentMoment(
  input: Omit<CreateMomentInput, "parentMomentIds"> & { parentMomentIds: Id[] },
  existingMoments: Moment[],
  now = new Date().toISOString(),
): Moment {
  const validIds = new Set(existingMoments.map((m) => m.id));
  const parentMomentIds = Array.from(new Set(input.parentMomentIds)).filter((id) =>
    validIds.has(id),
  );
  return createMoment({ ...input, parentMomentIds }, now);
}

/**
 * Checks whether adding `parentId` to `momentId` would introduce a cycle.
 */
export function wouldCreateCycle(
  moments: Moment[],
  momentId: Id,
  parentId: Id,
): boolean {
  if (momentId === parentId) return true;
  return isAncestorOf(moments, parentId, momentId);
}
