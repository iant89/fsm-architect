import type { CmpOp, GuardExpr, Scalar } from './types';

export interface GuardContext {
  vars: Record<string, Scalar>;
  outputs: Record<string, boolean>;
  payload: Record<string, Scalar>;
}

export function compare(op: CmpOp, a: Scalar | undefined, b: Scalar): boolean {
  if (a === undefined) return op === '!=';
  if (typeof a === 'number' && typeof b === 'number') {
    switch (op) {
      case '==':
        return a === b;
      case '!=':
        return a !== b;
      case '<':
        return a < b;
      case '<=':
        return a <= b;
      case '>':
        return a > b;
      case '>=':
        return a >= b;
    }
  }
  if (typeof a === typeof b) {
    switch (op) {
      case '==':
        return a === b;
      case '!=':
        return a !== b;
      default:
        return false; // ordering is meaningless for booleans/strings here
    }
  }
  return op === '!=';
}

function truthy(v: Scalar | undefined): boolean {
  if (v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return v.length > 0;
}

/** Deterministic guard evaluation — pure, no side effects (spec §9.3). */
export function evalGuard(expr: GuardExpr, ctx: GuardContext): boolean {
  switch (expr.kind) {
    case 'always':
      return true;
    case 'var':
      return truthy(ctx.vars[expr.name]);
    case 'cmp': {
      const source =
        expr.target === 'var'
          ? ctx.vars
          : expr.target === 'output'
            ? ctx.outputs
            : ctx.payload;
      return compare(expr.op, source[expr.name] as Scalar | undefined, expr.value);
    }
    case 'not':
      return !evalGuard(expr.expr, ctx);
    case 'and':
      return expr.exprs.every((e) => evalGuard(e, ctx));
    case 'or':
      return expr.exprs.some((e) => evalGuard(e, ctx));
  }
}

function scalarText(v: Scalar): string {
  if (typeof v === 'string') return `'${v}'`;
  return String(v);
}

/** Compact human-readable rendering, used on nodes, wires and in traces. */
export function guardSummary(expr: GuardExpr | undefined): string {
  if (!expr || expr.kind === 'always') return 'always true';
  switch (expr.kind) {
    case 'var':
      return expr.name;
    case 'cmp':
      return `${expr.name} ${expr.op} ${scalarText(expr.value)}`;
    case 'not':
      return `not (${guardSummary(expr.expr)})`;
    case 'and':
      return expr.exprs.map(guardSummary).join(' AND ');
    case 'or':
      return expr.exprs.map(guardSummary).join(' OR ');
  }
}
