/**
 * Inspector field editors: whitelisted action editor (§8.5) and guard
 * builder (§8.4). Both emit plain JSON values — discrete controls commit
 * through the store's history.
 */

import type { Catalogs, CmpOp, FSMAction, GuardExpr, Scalar, VariableDef } from '../fsm/model/types';

const OPS: CmpOp[] = ['==', '!=', '<', '<=', '>', '>='];

function parseScalarInput(raw: string, typeHint?: VariableDef['type'] | 'boolean' | 'number' | 'string'): Scalar {
  if (typeHint === 'boolean') return raw === 'true';
  if (typeHint === 'number') {
    const n = Number(raw);
    return Number.isNaN(n) ? 0 : n;
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const n = Number(raw);
  if (raw.trim() !== '' && !Number.isNaN(n)) return n;
  return raw;
}

interface ActionEditorProps {
  action: FSMAction;
  catalogs: Catalogs;
  onChange: (a: FSMAction) => void;
}

export function ActionEditor({ action, catalogs, onChange }: ActionEditorProps) {
  const set = (patch: Partial<FSMAction>) => onChange({ ...action, ...patch } as FSMAction);

  const kindSelect = (
    <select
      className="field-select"
      value={action.kind}
      onChange={(e) => {
        const kind = e.target.value as FSMAction['kind'];
        switch (kind) {
          case 'setOutput':
            onChange({ kind, output: catalogs.outputs[0]?.name ?? '', value: true });
            break;
          case 'setVar': {
            const v = catalogs.variables[0];
            onChange({ kind, variable: v?.name ?? '', value: v?.initial ?? false });
            break;
          }
          case 'increment':
          case 'decrement':
            onChange({ kind, variable: catalogs.variables.find((x) => x.type === 'number')?.name ?? '', by: 1 });
            break;
          case 'emit':
            onChange({ kind, event: catalogs.events[0]?.name ?? '' });
            break;
          case 'startTimer':
            onChange({ kind, timer: 't1', duration: 3 });
            break;
          case 'cancelTimer':
            onChange({ kind, timer: 't1' });
            break;
          case 'reserveResource':
          case 'releaseResource':
            onChange({ kind, resource: 'printer' });
            break;
          case 'recordResult':
            onChange({ kind, result: 'ok' });
            break;
          case 'log':
            onChange({ kind, message: 'Note' });
            break;
        }
      }}
    >
      <option value="setOutput">Set output</option>
      <option value="setVar">Set variable</option>
      <option value="increment">Increment variable</option>
      <option value="decrement">Decrement variable</option>
      <option value="emit">Emit event</option>
      <option value="startTimer">Start timer</option>
      <option value="cancelTimer">Cancel timer</option>
      <option value="reserveResource">Reserve resource</option>
      <option value="releaseResource">Release resource</option>
      <option value="recordResult">Record result</option>
      <option value="log">Log note</option>
    </select>
  );

  let params: React.ReactNode = null;
  switch (action.kind) {
    case 'setOutput':
      params = (
        <>
          <select className="field-select" value={action.output} onChange={(e) => set({ output: e.target.value })}>
            {catalogs.outputs.map((o) => (
              <option key={o.name} value={o.name}>{o.label}</option>
            ))}
          </select>
          <select
            className="field-select"
            value={action.value ? 'on' : 'off'}
            onChange={(e) => set({ value: e.target.value === 'on' })}
          >
            <option value="on">ON</option>
            <option value="off">OFF</option>
          </select>
        </>
      );
      break;
    case 'setVar': {
      const def = catalogs.variables.find((v) => v.name === action.variable);
      params = (
        <>
          <select className="field-select" value={action.variable} onChange={(e) => {
            const v = catalogs.variables.find((x) => x.name === e.target.value);
            onChange({ kind: 'setVar', variable: e.target.value, value: v?.initial ?? false });
          }}>
            {catalogs.variables.map((v) => (
              <option key={v.name} value={v.name}>{v.label}</option>
            ))}
          </select>
          <ScalarInput value={action.value} type={def?.type} values={def?.values} onChange={(v) => set({ value: v })} />
        </>
      );
      break;
    }
    case 'increment':
    case 'decrement':
      params = (
        <>
          <select className="field-select" value={action.variable} onChange={(e) => set({ variable: e.target.value })}>
            {catalogs.variables.map((v) => (
              <option key={v.name} value={v.name}>{v.label}</option>
            ))}
          </select>
          <input
            className="field-input field-number"
            type="number"
            min={1}
            value={action.by ?? 1}
            onChange={(e) => set({ by: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
            aria-label="Amount"
          />
        </>
      );
      break;
    case 'emit':
      params = (
        <select className="field-select" value={action.event} onChange={(e) => set({ event: e.target.value })}>
          {catalogs.events.map((ev) => (
            <option key={ev.name} value={ev.name}>{ev.label}</option>
          ))}
        </select>
      );
      break;
    case 'startTimer':
      params = (
        <>
          <input
            className="field-input"
            value={action.timer}
            onChange={(e) => set({ timer: e.target.value })}
            placeholder="timer name"
            aria-label="Timer name"
          />
          <input
            className="field-input field-number"
            type="number"
            min={1}
            value={action.duration}
            onChange={(e) => set({ duration: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
            aria-label="Duration in ticks"
          />
          <span className="field-hint">ticks → timerExpired event</span>
        </>
      );
      break;
    case 'cancelTimer':
      params = (
        <input
          className="field-input"
          value={action.timer}
          onChange={(e) => set({ timer: e.target.value })}
          placeholder="timer name"
          aria-label="Timer name"
        />
      );
      break;
    case 'reserveResource':
    case 'releaseResource':
      params = (
        <>
          <input
            className="field-input"
            value={action.resource}
            onChange={(e) => set({ resource: e.target.value })}
            placeholder="resource name"
            aria-label="Resource name"
          />
          <span className="field-hint">
            {action.kind === 'reserveResource' ? 'takes exclusive ownership' : 'frees ownership'}
          </span>
        </>
      );
      break;
    case 'recordResult':
      params = (
        <input
          className="field-input"
          value={action.result}
          onChange={(e) => set({ result: e.target.value })}
          placeholder="result label"
          aria-label="Result label"
        />
      );
      break;
    case 'log':
      params = (
        <input
          className="field-input"
          value={action.message}
          onChange={(e) => set({ message: e.target.value })}
          placeholder="Trace note…"
          aria-label="Log message"
        />
      );
      break;
  }

  return (
    <div className="action-editor">
      {kindSelect}
      {params}
    </div>
  );
}

export function ScalarInput({
  value,
  type,
  values,
  onChange,
}: {
  value: Scalar;
  type?: VariableDef['type'] | 'boolean' | 'number' | 'string';
  values?: string[];
  onChange: (v: Scalar) => void;
}) {
  if (type === 'boolean') {
    return (
      <select className="field-select" value={value === true ? 'true' : 'false'} onChange={(e) => onChange(e.target.value === 'true')}>
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    );
  }
  if (type === 'enum' && values && values.length > 0) {
    return (
      <select className="field-select" value={String(value)} onChange={(e) => onChange(e.target.value)}>
        {values.map((v) => (
          <option key={v} value={v}>{v}</option>
        ))}
      </select>
    );
  }
  return (
    <input
      className="field-input"
      type={type === 'number' ? 'number' : 'text'}
      value={String(value)}
      onChange={(e) => onChange(parseScalarInput(e.target.value, type))}
      aria-label="Value"
    />
  );
}

/* ---------------- Guard builder ---------------- */

type Clause = {
  negated: boolean;
  target: 'var' | 'output' | 'payload';
  name: string;
  op: CmpOp;
  value: Scalar;
};

function flattenGuard(guard: GuardExpr | undefined): { combinator: 'and' | 'or'; clauses: Clause[] } {
  if (!guard || guard.kind === 'always') return { combinator: 'and', clauses: [] };
  const toClause = (e: GuardExpr): Clause | null => {
    let negated = false;
    let expr = e;
    if (expr.kind === 'not') {
      negated = true;
      expr = expr.expr;
    }
    if (expr.kind === 'var') return { negated, target: 'var', name: expr.name, op: '==', value: true };
    if (expr.kind === 'cmp') return { negated, target: expr.target, name: expr.name, op: expr.op, value: expr.value };
    return null;
  };
  if (guard.kind === 'and' || guard.kind === 'or') {
    const clauses = guard.exprs.map(toClause).filter((c): c is Clause => c !== null);
    return { combinator: guard.kind, clauses };
  }
  const single = toClause(guard);
  return { combinator: 'and', clauses: single ? [single] : [] };
}

function buildGuard(combinator: 'and' | 'or', clauses: Clause[]): GuardExpr {
  if (clauses.length === 0) return { kind: 'always' };
  const exprs = clauses.map((c): GuardExpr => {
    const inner: GuardExpr =
      c.target === 'var' && c.op === '==' && c.value === true
        ? { kind: 'var', name: c.name }
        : { kind: 'cmp', target: c.target, name: c.name, op: c.op, value: c.value };
    return c.negated ? { kind: 'not', expr: inner } : inner;
  });
  if (exprs.length === 1) return exprs[0];
  return { kind: combinator, exprs };
}

export function GuardEditor({
  guard,
  catalogs,
  onChange,
}: {
  guard: GuardExpr | undefined;
  catalogs: Catalogs;
  onChange: (g: GuardExpr) => void;
}) {
  const { combinator, clauses } = flattenGuard(guard);
  const emit = (comb: 'and' | 'or', cls: Clause[]) => onChange(buildGuard(comb, cls));

  const updateClause = (i: number, patch: Partial<Clause>) => {
    const next = clauses.map((c, j) => (j === i ? { ...c, ...patch } : c));
    emit(combinator, next);
  };

  const nameOptions = (target: Clause['target']): { value: string; label: string }[] => {
    if (target === 'var') return catalogs.variables.map((v) => ({ value: v.name, label: v.label }));
    if (target === 'output') return catalogs.outputs.map((o) => ({ value: o.name, label: o.label }));
    return [];
  };

  const defaultClause = (): Clause => {
    const v = catalogs.variables[0];
    if (v) return { negated: false, target: 'var', name: v.name, op: '==', value: v.initial };
    const o = catalogs.outputs[0];
    return { negated: false, target: 'output', name: o?.name ?? '', op: '==', value: true };
  };

  return (
    <div className="guard-editor">
      {clauses.length === 0 && <p className="field-hint">No condition — this branch always passes. Add a clause to make it selective.</p>}
      {clauses.map((c, i) => (
        <div key={i} className="guard-clause">
          {i > 0 && (
            <select
              className="field-select field-combinator"
              value={combinator}
              onChange={(e) => emit(e.target.value as 'and' | 'or', clauses)}
              aria-label="Combine with previous clause using"
            >
              <option value="and">AND</option>
              <option value="or">OR</option>
            </select>
          )}
          <button
            type="button"
            className={`guard-not ${c.negated ? 'on' : ''}`}
            onClick={() => updateClause(i, { negated: !c.negated })}
            title="Negate this clause"
          >
            NOT
          </button>
          <select
            className="field-select"
            value={c.target}
            onChange={(e) => {
              const target = e.target.value as Clause['target'];
              const first = nameOptions(target)[0];
              updateClause(i, { target, name: first?.value ?? '', value: target === 'output' ? true : c.value });
            }}
            aria-label="Compare source"
          >
            <option value="var">Variable</option>
            <option value="output">Output</option>
            <option value="payload">Event payload</option>
          </select>
          {c.target === 'payload' ? (
            <input
              className="field-input"
              value={c.name}
              onChange={(e) => updateClause(i, { name: e.target.value })}
              placeholder="field name"
              aria-label="Payload field name"
            />
          ) : (
            <select className="field-select" value={c.name} onChange={(e) => updateClause(i, { name: e.target.value })} aria-label="Name">
              {nameOptions(c.target).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          )}
          <select className="field-select field-op" value={c.op} onChange={(e) => updateClause(i, { op: e.target.value as CmpOp })} aria-label="Operator">
            {OPS.map((op) => (
              <option key={op} value={op}>{op}</option>
            ))}
          </select>
          <ScalarInput
            value={c.value}
            type={c.target === 'output' ? 'boolean' : catalogs.variables.find((v) => v.name === c.name)?.type}
            values={catalogs.variables.find((v) => v.name === c.name)?.values}
            onChange={(v) => updateClause(i, { value: v })}
          />
          <button type="button" className="icon-btn small danger" onClick={() => emit(combinator, clauses.filter((_, j) => j !== i))} title="Remove clause">
            ×
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-small" onClick={() => emit(combinator, [...clauses, defaultClause()])}>
        + Add clause
      </button>
    </div>
  );
}
