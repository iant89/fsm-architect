/**
 * FSM Architect — graph compiler (spec §9, §16).
 *
 * The canvas is a *flow graph*: token movement between resting nodes
 * (State / End) may pass through intermediate Action and Condition nodes.
 * The compiler folds each such path into one EFSM transition:
 *
 *   transition = (from resting node, trigger event, AND-ed guard,
 *                 exit-actions + path actions + entry-actions, to resting node)
 *
 * Paths are enumerated deterministically. Ambiguities that would make
 * execution nondeterministic are rejected (spec §9.3); softer problems
 * (unreachable nodes, missing condition branches) become warnings that
 * feed diagnostics and the structural-quality score (§10.6, §12).
 */

import type {
  Catalogs,
  EditorEdge,
  EditorGraph,
  EditorNode,
  EndOutcome,
  FSMAction,
  GuardExpr,
} from '../model/types';
import { isRestingKind } from '../model/types';

export interface CompileIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface CompiledAction {
  action: FSMAction;
  /** Node the action came from (for trace highlighting); undefined for state entry/exit lists. */
  nodeId?: string;
}

export interface CompiledStateInfo {
  id: string;
  kind: 'state' | 'end';
  name: string;
  outcome?: EndOutcome;
}

export interface CompiledTransition {
  /** Stable id derived from the wiring (source, event, target, path edges) (§16). */
  id: string;
  from: string;
  /** Trigger event name, or '*' for "any event" (lowest priority). */
  event: string;
  guard?: GuardExpr;
  actions: CompiledAction[];
  to: string;
  /** Intermediate node ids along the path (trace highlighting). */
  via: string[];
  edgeIds: string[];
  /** Resolution priority: explicit event wires beat wildcards (§9.3). */
  priority: number;
}

export interface CompiledMachine {
  initialStateId: string;
  /** Actions executed at t=0 (path from Start + initial state's entry actions). */
  initialActions: CompiledAction[];
  states: Map<string, CompiledStateInfo>;
  transitions: CompiledTransition[];
  unreachableStateIds: string[];
  /** All nodes touched by at least one compiled path. */
  coveredNodeIds: Set<string>;
  /** Number of non-fatal compile warnings (feeds structural scoring). */
  warningCount: number;
  catalogs: Catalogs;
}

interface PathVariant {
  guard: GuardExpr[];
  actions: CompiledAction[];
  via: string[];
  edgeIds: string[];
  to: string;
}

const WILDCARD = '*';

export function compileGraph(
  graph: EditorGraph,
  catalogs: Catalogs,
): { machine: CompiledMachine | null; issues: CompileIssue[] } {
  const issues: CompileIssue[] = [];
  const err = (code: string, message: string, nodeId?: string, edgeId?: string) =>
    issues.push({ severity: 'error', code, message, nodeId, edgeId });
  const warn = (code: string, message: string, nodeId?: string, edgeId?: string) =>
    issues.push({ severity: 'warning', code, message, nodeId, edgeId });

  const nodes = new Map<string, EditorNode>(graph.nodes.map((n) => [n.id, n]));
  const outEdges = new Map<string, EditorEdge[]>();
  for (const e of graph.edges) {
    const list = outEdges.get(e.source) ?? [];
    list.push(e);
    outEdges.set(e.source, list);
  }
  const outs = (id: string) => outEdges.get(id) ?? [];

  /* ---------- structural validation ---------- */

  const starts = graph.nodes.filter((n) => n.type === 'start');
  if (starts.length === 0) {
    err('missing-start', 'The machine needs a Start node to define its initial state.');
  } else if (starts.length > 1) {
    err('multiple-starts', 'Only one Start node is allowed per machine.', starts[1].id);
  }

  for (const n of graph.nodes) {
    if (n.type === 'end' && outs(n.id).length > 0) {
      warn('end-has-outputs', `End node "${n.data.name}" has outgoing wires, but End terminates the flow.`, n.id);
    }
    if (n.type === 'action' && outs(n.id).length > 1) {
      warn('action-multiple-outputs', `Action "${n.data.name}" splits to ${outs(n.id).length} wires — after running, the flow could fork. Typically give it exactly one wire.`, n.id);
    }
    if (n.type === 'condition') {
      const branches = new Set(outs(n.id).map((e) => e.sourceHandle));
      if (!branches.has('true'))
        warn('condition-missing-branch', `Condition "${n.data.name}" has no True wire — that path goes nowhere.`, n.id);
      if (!branches.has('false'))
        warn('condition-missing-branch', `Condition "${n.data.name}" has no False wire — that path goes nowhere.`, n.id);
    }
  }

  /* ---------- walk a flow path through intermediate nodes ---------- */

  const covered = new Set<string>();

  function walk(
    nodeId: string,
    guard: GuardExpr[],
    actions: CompiledAction[],
    via: string[],
    edgeIds: string[],
    seen: Set<string>,
    results: PathVariant[],
    sourceNode: EditorNode,
  ): void {
    const node = nodes.get(nodeId);
    if (!node) return;
    covered.add(nodeId);

    if (isRestingKind(node.type)) {
      const entry = (node.data.entryActions ?? []).map((a) => ({ action: a, nodeId: node.id }));
      results.push({ guard, actions: [...actions, ...entry], via, edgeIds, to: node.id });
      return;
    }
    if (node.type === 'start') {
      err('path-returns-to-start', `Flow from "${sourceNode.data.name}" loops back into Start, which is not a state.`, node.id);
      return;
    }
    if (seen.has(nodeId)) {
      err(
        'zero-time-loop',
        `Flow from "${sourceNode.data.name}" loops forever without reaching a State (zero-time loop at "${node.data.name}").`,
        node.id,
      );
      return;
    }
    seen.add(nodeId);

    if (node.type === 'action') {
      const next: CompiledAction[] = node.data.action
        ? [...actions, { action: node.data.action, nodeId: node.id }]
        : actions;
      if (!node.data.action) {
        warn('action-empty', `Action node "${node.data.name}" has no operation configured.`, node.id);
      }
      const out = outs(node.id);
      if (out.length === 0) {
        err('dead-end', `Flow from "${sourceNode.data.name}" stops at "${node.data.name}" — it never reaches a State or End.`, node.id);
        return;
      }
      for (const e of out) walk(e.target, guard, next, via, [...edgeIds, e.id], new Set(seen), results, sourceNode);
      return;
    }

    if (node.type === 'condition') {
      const guardExpr: GuardExpr = node.data.guard ?? { kind: 'always' };
      for (const e of outs(node.id)) {
        const branchGuard: GuardExpr =
          e.sourceHandle === 'false' ? { kind: 'not', expr: guardExpr } : guardExpr;
        walk(e.target, [...guard, branchGuard], actions, [...via, node.id], [...edgeIds, e.id], new Set(seen), results, sourceNode);
      }
      return;
    }
    seen.delete(nodeId);
  }

  function walkFromEdge(edge: EditorEdge, sourceNode: EditorNode, results: PathVariant[]): void {
    covered.add(edge.source);
    covered.add(edge.target);
    walk(edge.target, [], [], [], [edge.id], new Set(), results, sourceNode);
  }

  /* ---------- initial configuration ---------- */

  let initialStateId: string | null = null;
  let initialActions: CompiledAction[] = [];
  const startNode = starts[0];
  if (startNode) {
    covered.add(startNode.id);
    const out = outs(startNode.id);
    if (out.length === 0) {
      err('start-disconnected', 'Start is not connected to anything. Wire it to the first State.', startNode.id);
    } else if (out.length > 1) {
      err('start-multiple-outputs', 'Start must lead to exactly one initial State. Give it a single outgoing wire.', startNode.id);
    } else {
      const variants: PathVariant[] = [];
      walkFromEdge(out[0], startNode, variants);
      if (variants.length === 1) {
        initialStateId = variants[0].to;
        initialActions = variants[0].actions;
      } else if (variants.length > 1) {
        err('ambiguous-initial', `Start can reach ${variants.length} different States before any event arrives — the initial state would be ambiguous.`, startNode.id);
      }
    }
  }

  /* ---------- transitions from every resting node ---------- */

  const transitions: CompiledTransition[] = [];
  const resting = graph.nodes.filter((n) => isRestingKind(n.type));

  for (const r of resting) {
    if (r.type === 'end') continue; // terminal: no outgoing semantics
    const exitActions = (r.data.exitActions ?? []).map((a) => ({ action: a, nodeId: r.id }));
    for (const e of outs(r.id)) {
      const trigger = e.data?.event ?? WILDCARD;
      const variants: PathVariant[] = [];
      walkFromEdge(e, r, variants);
      for (const v of variants) {
        const guard: GuardExpr | undefined =
          v.guard.length === 0
            ? undefined
            : v.guard.length === 1
              ? v.guard[0]
              : { kind: 'and', exprs: v.guard };
        transitions.push({
          id: `${r.id}|${trigger}|${v.to}|${v.edgeIds.join('>')}`,
          from: r.id,
          event: trigger,
          guard,
          actions: [...exitActions, ...v.actions],
          to: v.to,
          via: v.via,
          edgeIds: v.edgeIds,
          priority: trigger === '*' ? 0 : 1,
        });
      }
    }
  }

  /* ---------- ambiguity: same (state,event) with unguarded rivals ---------- */

  const groups = new Map<string, CompiledTransition[]>();
  for (const t of transitions) {
    const key = `${t.from}␟${t.event}`;
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const unguarded = list.filter((t) => !t.guard || t.guard.kind === 'always');
    const fromName = nodes.get(list[0].from)?.data.name ?? 'State';
    const evName = list[0].event === WILDCARD ? 'any event' : `"${list[0].event}"`;
    if (unguarded.length > 1) {
      err(
        'ambiguous-transition',
        `State "${fromName}" has ${unguarded.length} unconditional transitions for ${evName} — execution would be nondeterministic. Remove one or guard it with a Condition.`,
        list[0].from,
      );
    } else {
      warn(
        'possible-ambiguity',
        `State "${fromName}" has multiple guarded transitions for ${evName}. If more than one guard is true, the first wired path wins.`,
        list[0].from,
      );
    }
  }

  /* ---------- reachability over resting graph ---------- */

  const states = new Map<string, CompiledStateInfo>();
  for (const r of resting) {
    states.set(r.id, {
      id: r.id,
      kind: r.type === 'end' ? 'end' : 'state',
      name: r.data.name,
      outcome: r.type === 'end' ? (r.data.outcome ?? 'success') : undefined,
    });
  }

  const unreachableStateIds: string[] = [];
  if (initialStateId) {
    const adj = new Map<string, Set<string>>();
    for (const t of transitions) {
      const s = adj.get(t.from) ?? new Set<string>();
      s.add(t.to);
      adj.set(t.from, s);
    }
    const reached = new Set<string>([initialStateId]);
    const queue = [initialStateId];
    while (queue.length > 0) {
      const cur = queue.shift() as string;
      for (const nxt of adj.get(cur) ?? []) {
        if (!reached.has(nxt)) {
          reached.add(nxt);
          queue.push(nxt);
        }
      }
    }
    for (const r of resting) {
      if (!reached.has(r.id)) {
        unreachableStateIds.push(r.id);
        warn('unreachable-state', `State "${r.data.name}" can never be entered from Start.`, r.id);
      }
    }
  }

  for (const n of graph.nodes) {
    if (!covered.has(n.id) && !unreachableStateIds.includes(n.id)) {
      if (n.type !== 'start') {
        warn('orphan-node', `"${n.data.name}" is not connected into any flow path.`, n.id);
      }
    }
  }

  /* ---------- action & guard validation against catalogs ---------- */

  const outputNames = new Set(catalogs.outputs.map((o) => o.name));
  const variableByName = new Map(catalogs.variables.map((v) => [v.name, v]));
  const eventNames = new Set(catalogs.events.map((e) => e.name));

  const validateAction = (a: FSMAction, node: EditorNode) => {
    switch (a.kind) {
      case 'setOutput':
        if (!outputNames.has(a.output))
          err('unknown-output', `"${node.data.name}": output "${a.output}" is not in this level's output catalog.`, node.id);
        break;
      case 'setVar': {
        const v = variableByName.get(a.variable);
        if (!v) err('unknown-variable', `"${node.data.name}": variable "${a.variable}" is not declared for this level.`, node.id);
        break;
      }
      case 'increment':
      case 'decrement': {
        const v = variableByName.get(a.variable);
        if (!v) err('unknown-variable', `"${node.data.name}": variable "${a.variable}" is not declared for this level.`, node.id);
        else if (v.type !== 'number')
          err('variable-not-numeric', `"${node.data.name}": cannot increment ${v.type} variable "${a.variable}".`, node.id);
        break;
      }
      case 'emit':
        if (!a.event.trim()) err('empty-event', `"${node.data.name}": emitted event name is empty.`, node.id);
        else if (!eventNames.has(a.event) && !transitions.some((t) => t.event === a.event))
          warn('emit-no-listener', `"${node.data.name}": emits "${a.event}", but no transition listens for it.`, node.id);
        break;
      case 'startTimer':
        if (!Number.isInteger(a.duration) || a.duration < 1)
          err('invalid-timer-duration', `"${node.data.name}": timer duration must be a positive whole number of ticks.`, node.id);
        break;
      case 'reserveResource':
      case 'releaseResource':
        if (!a.resource.trim())
          err('empty-resource', `"${node.data.name}": resource name must not be empty.`, node.id);
        break;
      case 'recordResult':
        if (!a.result.trim())
          err('empty-result', `"${node.data.name}": result label must not be empty.`, node.id);
        break;
      default:
        break;
    }
  };

  const validateGuard = (g: GuardExpr, node: EditorNode): void => {
    switch (g.kind) {
      case 'var':
        if (!variableByName.has(g.name))
          err('unknown-variable', `Condition "${node.data.name}": variable "${g.name}" is not declared for this level.`, node.id);
        break;
      case 'cmp':
        if (g.target === 'var' && !variableByName.has(g.name))
          err('unknown-variable', `Condition "${node.data.name}": variable "${g.name}" is not declared for this level.`, node.id);
        if (g.target === 'output' && !outputNames.has(g.name))
          err('unknown-output', `Condition "${node.data.name}": output "${g.name}" is not in this level's output catalog.`, node.id);
        break;
      case 'not':
        validateGuard(g.expr, node);
        break;
      case 'and':
      case 'or':
        g.exprs.forEach((e) => validateGuard(e, node));
        break;
      case 'always':
        break;
    }
  };

  for (const n of graph.nodes) {
    for (const a of n.data.entryActions ?? []) validateAction(a, n);
    for (const a of n.data.exitActions ?? []) validateAction(a, n);
    if (n.type === 'action' && n.data.action) validateAction(n.data.action, n);
    if (n.type === 'condition' && n.data.guard) validateGuard(n.data.guard, n);
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  if (hasErrors || !initialStateId) {
    return { machine: null, issues };
  }

  return {
    machine: {
      initialStateId,
      initialActions,
      states,
      transitions,
      unreachableStateIds,
      coveredNodeIds: covered,
      warningCount: issues.filter((i) => i.severity === 'warning').length,
      catalogs,
    },
    issues,
  };
}
