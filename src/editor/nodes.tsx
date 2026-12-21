/**
 * Custom xyflow node components (spec §5.4, §6.4, Appendix B mockups).
 * Dark graphite cards on the ivory canvas, kind-colored accent + icon,
 * a one-line configuration chip, typed ports (condition: true/false).
 */

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore, type FNode } from './store';
import { actionSummary, resolversFromCatalogs } from '../fsm/model/actions';
import { guardSummary } from '../fsm/model/guards';
import type { EditorNodeData } from '../fsm/model/types';
import { NODE_META, NodeKindIcon } from '../components/icons';

function useNodeFlags(id: string) {
  return useEditorStore(
    useShallow((s) => {
      const pb = s.playback;
      const isActiveState = pb.active && pb.activeStateId === id;
      const isActiveNode = pb.active && pb.activeNodeId === id;
      const dimmed = pb.active && !isActiveState && !isActiveNode;
      const issues = s.issuesByNode[id] ?? [];
      const hasError = issues.some((i) => i.severity === 'error');
      // Fault marker (§11.3): the current trace entry is a runtime fault here.
      const cur = pb.active ? pb.trace[pb.index] : undefined;
      const hasFault = !!cur && cur.type === 'fault' && cur.stateId === id;
      return { isActiveState, isActiveNode, dimmed, issueCount: issues.length, hasError, hasFault };
    }),
  );
}

function IssueBadge({ count, hasError }: { count: number; hasError: boolean }) {
  if (count === 0) return null;
  return (
    <span
      className={`node-issue-badge ${hasError ? 'error' : 'warning'}`}
      title={`${count} diagnostic${count > 1 ? 's' : ''} on this node`}
    >
      {count}
    </span>
  );
}

interface ShellProps {
  id: string;
  data: EditorNodeData;
  selected: boolean;
  subtitle: string;
  chip?: string;
  children?: React.ReactNode;
}

function NodeShell({ id, data, selected, subtitle, chip, children }: ShellProps) {
  const meta = NODE_META[data.kind];
  const flags = useNodeFlags(id);
  const classes = [
    'fsm-node',
    selected ? 'selected' : '',
    flags.isActiveState ? 'sim-active-state' : '',
    flags.isActiveNode && !flags.isActiveState ? 'sim-active-node' : '',
    flags.dimmed ? 'sim-dimmed' : '',
    flags.hasFault ? 'sim-fault' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} style={{ ['--accent' as string]: meta.color }}>
      <div className="fsm-node-accent" />
      <div className="fsm-node-head">
        <span className="fsm-node-icon" style={{ background: meta.colorSoft, color: meta.color }}>
          <NodeKindIcon kind={data.kind} size={17} />
        </span>
        <span className="fsm-node-titles">
          <span className="fsm-node-name">{data.name}</span>
          <span className="fsm-node-sub">{subtitle}</span>
        </span>
      </div>
      {chip && <div className="fsm-node-chip"><span className="fsm-node-chip-dot" />{chip}</div>}
      {data.description && data.description.trim() !== '' && (
        <span className="node-comment-badge" title={data.description}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </span>
      )}
      <IssueBadge count={flags.issueCount} hasError={flags.hasError} />
      {children}
    </div>
  );
}

function InHandle() {
  return <Handle type="target" position={Position.Left} id="in" className="fsm-handle" />;
}
function OutHandle() {
  return <Handle type="source" position={Position.Right} id="out" className="fsm-handle" />;
}

export const StartNode = memo(({ id, data, selected }: NodeProps<FNode>) => (
  <NodeShell id={id} data={data} selected={selected} subtitle="Entry">
    <OutHandle />
  </NodeShell>
));

export const StateNode = memo(({ id, data, selected }: NodeProps<FNode>) => {
  const catalogs = useEditorStore((s) => s.catalogs);
  const resolvers = resolversFromCatalogs(catalogs);
  const entry = data.entryActions ?? [];
  const chip = entry.length
    ? `On Entry: ${actionSummary(entry[0], resolvers)}${entry.length > 1 ? ` +${entry.length - 1}` : ''}`
    : undefined;
  return (
    <NodeShell id={id} data={data} selected={selected} subtitle="State" chip={chip}>
      <InHandle />
      <OutHandle />
    </NodeShell>
  );
});

export const ActionNode = memo(({ id, data, selected }: NodeProps<FNode>) => {
  const catalogs = useEditorStore((s) => s.catalogs);
  const resolvers = resolversFromCatalogs(catalogs);
  const chip = data.action ? actionSummary(data.action, resolvers) : 'No operation set';
  return (
    <NodeShell id={id} data={data} selected={selected} subtitle="Action" chip={chip}>
      <InHandle />
      <OutHandle />
    </NodeShell>
  );
});

export const EndNode = memo(({ id, data, selected }: NodeProps<FNode>) => {
  const outcomeLabel =
    data.outcome === 'failure' ? 'Failure' : data.outcome === 'cancelled' ? 'Cancelled' : 'Success';
  return (
    <NodeShell id={id} data={data} selected={selected} subtitle={`End · ${outcomeLabel}`}>
      <InHandle />
    </NodeShell>
  );
});

/**
 * Condition: amber diamond with True (right vertex) / False (bottom vertex)
 * ports, mirroring the mockups. The guard summary rides underneath.
 */
export const ConditionNode = memo(({ id, data, selected }: NodeProps<FNode>) => {
  const meta = NODE_META.condition;
  const flags = useNodeFlags(id);
  const classes = [
    'fsm-condition',
    selected ? 'selected' : '',
    flags.isActiveNode ? 'sim-active-node' : '',
    flags.dimmed ? 'sim-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} style={{ ['--accent' as string]: meta.color }}>
      <div className="fsm-condition-diamond" />
      <div className="fsm-condition-label">
        <span className="fsm-condition-q">?</span>
        <span className="fsm-condition-name">{data.name}</span>
      </div>
      <div className="fsm-condition-guard">{guardSummary(data.guard)}</div>
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        className="fsm-handle"
        style={{ left: -6, top: '50%' }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="true"
        className="fsm-handle handle-true"
        style={{ right: -6, top: '50%' }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="false"
        className="fsm-handle handle-false"
        style={{ bottom: -6, left: '50%', top: 'auto' }}
      />
      <IssueBadge count={flags.issueCount} hasError={flags.hasError} />
    </div>
  );
});

export const nodeTypes = {
  start: StartNode,
  state: StateNode,
  condition: ConditionNode,
  action: ActionNode,
  end: EndNode,
};
