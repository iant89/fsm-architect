import type { Catalogs, FSMAction } from './types';

export interface LabelResolvers {
  outputLabel?: (name: string) => string;
  variableLabel?: (name: string) => string;
  eventLabel?: (name: string) => string;
}

export function resolversFromCatalogs(catalogs: Catalogs): LabelResolvers {
  const out = new Map(catalogs.outputs.map((o) => [o.name, o.label]));
  const vars = new Map(catalogs.variables.map((v) => [v.name, v.label]));
  const evs = new Map(catalogs.events.map((e) => [e.name, e.label]));
  return {
    outputLabel: (n) => out.get(n) ?? n,
    variableLabel: (n) => vars.get(n) ?? n,
    eventLabel: (n) => evs.get(n) ?? n,
  };
}

/** One-line description of an action, for node chips / inspector / traces. */
export function actionSummary(a: FSMAction, r: LabelResolvers = {}): string {
  const out = r.outputLabel ?? ((n: string) => n);
  const v = r.variableLabel ?? ((n: string) => n);
  const ev = r.eventLabel ?? ((n: string) => n);
  switch (a.kind) {
    case 'setOutput':
      return `${out(a.output)} → ${a.value ? 'ON' : 'OFF'}`;
    case 'setVar':
      return `${v(a.variable)} = ${typeof a.value === 'string' ? `'${a.value}'` : String(a.value)}`;
    case 'increment':
      return `${v(a.variable)} += ${a.by ?? 1}`;
    case 'decrement':
      return `${v(a.variable)} -= ${a.by ?? 1}`;
    case 'emit':
      return `Emit ${ev(a.event)}`;
    case 'startTimer':
      return `Start timer "${a.timer}" (${a.duration}t)`;
    case 'cancelTimer':
      return `Cancel timer "${a.timer}"`;
    case 'reserveResource':
      return `Reserve resource "${a.resource}"`;
    case 'releaseResource':
      return `Release resource "${a.resource}"`;
    case 'recordResult':
      return `Record result "${a.result}"`;
    case 'log':
      return a.message;
  }
}
