/**
 * Right-hand inspector (mockups: properties + requirements + minimap panel).
 * Node/edge property editors for the selection; otherwise level brief,
 * acceptance checklist / last-run results, and clickable diagnostics.
 */

import { useEditorStore, type FEdge, type FNode } from './store';
import { ActionEditor, GuardEditor } from './fields';
import { TracePanel } from './playback';
import { newDefaultAction } from './store';
import { useWireRoutes } from './wireRouting';
import { CHALLENGES } from '../simulator/verifier/challenges';
import type { FSMAction } from '../fsm/model/types';
import type { SandboxCatalogs } from '../persistence/storage';
import {
  IconAlert,
  IconCheck,
  IconCopy,
  IconTrash,
  IconX,
  NodeKindIcon,
  NODE_META,
} from '../components/icons';

export function Inspector({ className = '' }: { className?: string }) {
  const selectedNode = useEditorStore((s) => s.nodes.find((n) => n.selected));
  const selectedEdge = useEditorStore((s) => s.edges.find((e) => e.selected));
  const playbackActive = useEditorStore((s) => s.playback.active);

  return (
    <aside className={`inspector ${className}`}>
      {playbackActive && <TracePanel />}
      {selectedNode ? (
        <NodeInspector node={selectedNode} />
      ) : selectedEdge ? (
        <EdgeInspector edge={selectedEdge} />
      ) : (
        <OverviewPanel />
      )}
    </aside>
  );
}

function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="inspector-section-head">
      <span>{children}</span>
      {right}
    </div>
  );
}

function NodeInspector({ node }: { node: FNode }) {
  const catalogs = useEditorStore((s) => s.catalogs);
  const inCount = useEditorStore((s) => s.edges.filter((e) => e.target === node.id).length);
  const outCount = useEditorStore((s) => s.edges.filter((e) => e.source === node.id).length);
  const updateNodeData = useEditorStore((s) => s.updateNodeData);
  const beginUndoPoint = useEditorStore((s) => s.beginUndoPoint);
  const endUndoPoint = useEditorStore((s) => s.endUndoPoint);
  const removeSelection = useEditorStore((s) => s.removeSelection);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const data = node.data;
  const meta = NODE_META[data.kind];

  return (
    <div className="inspector-body">
      <div className="inspector-node-head">
        <span className="fsm-node-icon big" style={{ background: meta.colorSoft, color: meta.color }}>
          <NodeKindIcon kind={data.kind} size={20} />
        </span>
        <span>
          <div className="inspector-node-title">{data.name}</div>
          <div className="inspector-node-kind" style={{ color: meta.color }}>{data.kind}</div>
        </span>
      </div>

      <SectionTitle>Properties</SectionTitle>
      <label className="field-label">
        Name
        <input
          className="field-input"
          value={data.name}
          onFocus={beginUndoPoint}
          onChange={(e) => updateNodeData(node.id, { name: e.target.value }, { history: false })}
          onBlur={endUndoPoint}
          aria-label="Node name"
        />
      </label>
      <label className="field-label">
        Description
        <textarea
          className="field-input field-textarea"
          value={data.description ?? ''}
          placeholder="What does this node represent?"
          onFocus={beginUndoPoint}
          onChange={(e) => updateNodeData(node.id, { description: e.target.value }, { history: false })}
          onBlur={endUndoPoint}
          rows={2}
        />
      </label>

      {data.kind === 'start' && (
        <p className="inspector-note">
          The machine begins here. Wire Start to the first State — everything
          reachable from it defines the initial configuration.
        </p>
      )}

      {data.kind === 'state' && (
        <>
          <SectionTitle>Entry actions</SectionTitle>
          <ActionListEditor
            actions={data.entryActions ?? []}
            onChange={(entryActions) => updateNodeData(node.id, { entryActions })}
          />
          <SectionTitle>Exit actions</SectionTitle>
          <ActionListEditor
            actions={data.exitActions ?? []}
            onChange={(exitActions) => updateNodeData(node.id, { exitActions })}
          />
        </>
      )}

      {data.kind === 'condition' && (
        <>
          <SectionTitle>Guard — take True branch when</SectionTitle>
          <GuardEditor
            guard={data.guard}
            catalogs={catalogs}
            onChange={(guard) => updateNodeData(node.id, { guard })}
          />
          <p className="inspector-note">
            The guard is evaluated against variables, outputs, and the event
            payload that triggered this transition.
          </p>
        </>
      )}

      {data.kind === 'action' && (
        <>
          <SectionTitle>Operation</SectionTitle>
          <ActionEditor
            action={data.action ?? newDefaultAction(catalogs)}
            catalogs={catalogs}
            onChange={(action) => updateNodeData(node.id, { action })}
          />
        </>
      )}

      {data.kind === 'end' && (
        <>
          <label className="field-label">
            Terminal outcome
            <select
              className="field-select"
              value={data.outcome ?? 'success'}
              onChange={(e) => updateNodeData(node.id, { outcome: e.target.value as typeof data.outcome })}
            >
              <option value="success">Success — job complete</option>
              <option value="failure">Failure — job failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <p className="inspector-note">
            Reaching this node ends the run with the chosen outcome. Whether
            that outcome is acceptable is decided by the level contract.
          </p>
        </>
      )}

      <SectionTitle>Connections</SectionTitle>
      <div className="inspector-connections">
        <span>Inputs <strong>{inCount}</strong></span>
        <span>Outputs <strong>{outCount}</strong></span>
      </div>

      <div className="inspector-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={duplicateSelected}>
          <IconCopy size={14} /> Duplicate
        </button>
        <button type="button" className="btn btn-danger-ghost btn-small" onClick={removeSelection}>
          <IconTrash size={14} /> Delete
        </button>
      </div>
    </div>
  );
}

function ActionListEditor({ actions, onChange }: { actions: FSMAction[]; onChange: (a: FSMAction[]) => void }) {
  const catalogs = useEditorStore((s) => s.catalogs);
  return (
    <div className="action-list">
      {actions.length === 0 && <p className="field-hint">No actions — this state changes nothing on entry/exit.</p>}
      {actions.map((a, i) => (
        <div key={i} className="action-list-row">
          <ActionEditor action={a} catalogs={catalogs} onChange={(next) => onChange(actions.map((x, j) => (j === i ? next : x)))} />
          <button
            type="button"
            className="icon-btn small danger"
            title="Remove action"
            onClick={() => onChange(actions.filter((_, j) => j !== i))}
          >
            <IconX size={13} />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-small" onClick={() => onChange([...actions, newDefaultAction(catalogs)])}>
        + Add action
      </button>
    </div>
  );
}

function EdgeInspector({ edge }: { edge: FEdge }) {
  const catalogs = useEditorStore((s) => s.catalogs);
  const sourceNode = useEditorStore((s) => s.nodes.find((n) => n.id === edge.source));
  const targetNode = useEditorStore((s) => s.nodes.find((n) => n.id === edge.target));
  const updateEdgeData = useEditorStore((s) => s.updateEdgeData);
  const removeSelection = useEditorStore((s) => s.removeSelection);
  const setEdgeWaypoints = useEditorStore((s) => s.setEdgeWaypoints);
  const route = useWireRoutes((s) => s.routes[edge.id]);
  const waypoints = edge.data?.waypoints ?? [];

  const fromResting = sourceNode?.type === 'state';

  return (
    <div className="inspector-body">
      <div className="inspector-node-head">
        <span className="fsm-node-icon big" style={{ background: 'rgba(56,189,248,0.16)', color: '#38bdf8' }}>
          <IconAlert size={18} />
        </span>
        <span>
          <div className="inspector-node-title">Wire</div>
          <div className="inspector-node-kind" style={{ color: '#38bdf8' }}>
            {sourceNode?.data.name ?? '?'} → {targetNode?.data.name ?? '?'}
          </div>
        </span>
      </div>

      {edge.sourceHandle === 'true' || edge.sourceHandle === 'false' ? (
        <>
          <SectionTitle>Condition branch</SectionTitle>
          <p className="inspector-note">
            This wire carries the flow when the condition evaluates{' '}
            <strong>{edge.sourceHandle === 'true' ? 'True' : 'False'}</strong>.
          </p>
        </>
      ) : fromResting ? (
        <>
          <label className="field-label">
            Trigger event
            <select
              className="field-select"
              value={edge.data?.event ?? ''}
              onChange={(e) => updateEdgeData(edge.id, { event: e.target.value || undefined })}
            >
              <option value="">Any event (fallback)</option>
              {catalogs.events.map((ev) => (
                <option key={ev.name} value={ev.name}>{ev.label}</option>
              ))}
            </select>
          </label>
          <p className="inspector-note">
            Leaving “{sourceNode?.data.name}”, the machine follows this wire when the
            selected event arrives. “Any event” wires only fire when no specific
            event wire matches.
          </p>
        </>
      ) : (
        <p className="inspector-note">
          The flow always takes this wire when reached — events and guards only
          decide which wire leaves a State.
        </p>
      )}

      <SectionTitle>Routing</SectionTitle>
      <p className="inspector-note">
        Wires are routed automatically around nodes. Drag a waypoint handle on the
        selected wire (or add one here) to pin the route through a corridor.
      </p>
      <div className="waypoint-list">
        {waypoints.length === 0 ? (
          <span className="inspector-note">Automatic route</span>
        ) : (
          waypoints.map((w, i) => (
            <span key={i} className="waypoint-chip mono">
              ({Math.round(w.x)}, {Math.round(w.y)})
              <button
                type="button"
                className="waypoint-remove"
                aria-label={`Remove waypoint ${i + 1}`}
                onClick={() => setEdgeWaypoints(edge.id, waypoints.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>
      <div className="inspector-actions">
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => {
            const px = route?.labelX ?? 0;
            const py = (route?.labelY ?? 0) + 40;
            setEdgeWaypoints(edge.id, [...waypoints, { x: Math.round(px / 16) * 16, y: Math.round(py / 16) * 16 }]);
          }}
        >
          Add waypoint
        </button>
        {waypoints.length > 0 && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEdgeWaypoints(edge.id, [])}>
            Clear waypoints
          </button>
        )}
        <button type="button" className="btn btn-danger-ghost btn-small" onClick={removeSelection}>
          <IconTrash size={14} /> Delete wire
        </button>
      </div>
    </div>
  );
}

function SandboxSignals() {
  const catalogs = useEditorStore((s) => s.catalogs);
  const setCatalogs = useEditorStore((s) => s.setSandboxCatalogs);
  const resetCatalogs = useEditorStore((s) => s.resetSandboxCatalogs);

  const updateVariable = (name: string, patch: { initial?: number | boolean; min?: number; max?: number; label?: string }) => {
    setCatalogs({
      ...(catalogs as unknown as SandboxCatalogs),
      variables: catalogs.variables.map((v) => (v.name === name ? { ...v, ...patch } : v)),
    });
  };

  return (
    <details className="sandbox-signals">
      <summary>Customize sandbox signals</summary>
      <p className="inspector-note">
        Events, outputs and variables available in the sandbox. Changes persist across sessions.
      </p>
      <div className="signal-group">
        <div className="signal-title">Variables</div>
        {catalogs.variables.map((v) => (
          <div key={v.name} className="signal-row">
            <span className="signal-name">{v.name}</span>
            <input
              className="field-input slim"
              aria-label={`${v.name} initial value`}
              type={v.type === 'number' ? 'number' : 'text'}
              value={String(v.initial)}
              onChange={(e) => {
                if (v.type === 'number') {
                  const n = Number(e.target.value);
                  if (!Number.isNaN(n)) updateVariable(v.name, { initial: n });
                } else {
                  updateVariable(v.name, { initial: e.target.value === 'true' });
                }
              }}
            />
          </div>
        ))}
      </div>
      <div className="signal-group">
        <div className="signal-title">Outputs</div>
        {catalogs.outputs.map((o) => (
          <div key={o.name} className="signal-row">
            <span className="signal-name">{o.name}</span>
            <label className="signal-toggle">
              <input
                type="checkbox"
                checked={o.initial}
                onChange={(e) =>
                  setCatalogs({
                    ...(catalogs as unknown as SandboxCatalogs),
                    outputs: catalogs.outputs.map((x) => (x.name === o.name ? { ...x, initial: e.target.checked } : x)),
                  })
                }
              />
              starts on
            </label>
          </div>
        ))}
      </div>
      <div className="signal-group">
        <div className="signal-title">Events</div>
        {catalogs.events.map((ev) => (
          <div key={ev.name} className="signal-row">
            <span className="signal-name">{ev.label}</span>
            <span className="signal-meta">{ev.name}</span>
          </div>
        ))}
      </div>
      <div className="inspector-actions">
        <button type="button" className="btn btn-ghost btn-small" onClick={resetCatalogs}>
          Reset to defaults
        </button>
      </div>
    </details>
  );
}

function ChallengeToggles() {
  const challenges = useEditorStore((s) => s.challenges);
  const toggleChallenge = useEditorStore((s) => s.toggleChallenge);
  const level = useEditorStore((s) => s.level);
  if (!level) return null;
  return (
    <details className="challenge-panel">
      <summary>Challenge Mode ({challenges.length})</summary>
      <p className="inspector-note">
        Optional restrictions scored separately from the base inspection (§4.4).
      </p>
      {CHALLENGES.map((c) => (
        <label key={c.id} className="challenge-row">
          <input
            type="checkbox"
            checked={challenges.includes(c.id)}
            onChange={() => toggleChallenge(c.id)}
          />
          <span>
            <span className="challenge-label">{c.label}</span>
            <span className="challenge-desc">{c.description}</span>
          </span>
        </label>
      ))}
    </details>
  );
}

function GroupList() {
  const groups = useEditorStore((s) => s.groups);
  const renameGroup = useEditorStore((s) => s.renameGroup);
  const removeGroup = useEditorStore((s) => s.removeGroup);
  const selectOnly = useEditorStore((s) => s.selectOnly);
  if (groups.length === 0) return null;
  return (
    <>
      <SectionTitle>Groups</SectionTitle>
      <div className="group-list">
        {groups.map((g) => (
          <div key={g.id} className="group-row">
            <input
              className="field-input slim"
              value={g.name}
              aria-label="Group name"
              onChange={(e) => renameGroup(g.id, e.target.value)}
            />
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => {
                const first = g.nodeIds[0];
                if (first) selectOnly(first);
              }}
              title="Select a member node"
            >
              {g.nodeIds.length}
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost btn-small"
              onClick={() => removeGroup(g.id)}
              title="Remove group frame"
            >
              <IconTrash size={13} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function OverviewPanel() {
  const level = useEditorStore((s) => s.level);
  const sandbox = useEditorStore((s) => s.sandbox);
  const issues = useEditorStore((s) => s.issues);
  const lastResult = useEditorStore((s) => s.lastResult);
  const selectOnly = useEditorStore((s) => s.selectOnly);

  const diagnostics = [
    ...issues.map((i) => ({ text: i.message, severity: i.severity, nodeId: i.nodeId, code: i.code })),
    ...(lastResult?.diagnostics ?? []).map((d) => ({ text: d.text, severity: d.severity, nodeId: d.nodeId, code: d.code })),
  ];
  const seen = new Set<string>();
  const deduped = diagnostics.filter((d) => {
    if (seen.has(d.text)) return false;
    seen.add(d.text);
    return true;
  });

  return (
    <div className="inspector-body">
      {sandbox ? (
        <>
          <SectionTitle>Sandbox Laboratory</SectionTitle>
          <p className="inspector-note">
            A freeform bench with generic signals. Build anything, inject events
            from the panel on the canvas, and watch the trace. No scoring here.
          </p>
          <SandboxSignals />
        </>
      ) : level ? (
        <>
          <SectionTitle>Job brief</SectionTitle>
          <p className="inspector-note strong">{level.endResult}</p>
          <ol className="brief-steps">
            {level.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <ChallengeToggles />
        </>
      ) : null}

      {level && (
        <>
          <SectionTitle
            right={
              lastResult ? (
                <span className={lastResult.passed ? 'req-status met' : 'req-status unmet'}>
                  {lastResult.requirementResults.filter((r) => r.passed).length}/{lastResult.requirementResults.length} Met
                </span>
              ) : undefined
            }
          >
            Requirements
          </SectionTitle>
          {lastResult ? (
            <div className="req-list">
              {level.scenarios.map((sc) => {
                const reqs = lastResult.requirementResults.filter((r) => r.scenario === sc.name);
                if (reqs.length === 0) return null;
                return (
                  <div key={sc.name} className="req-group">
                    <div className="req-group-title">{sc.name}</div>
                    {reqs.map((r) => (
                      <div key={r.requirement.id} className={`req-row ${r.passed ? 'passed' : 'failed'}`}>
                        <span className="req-icon">{r.passed ? <IconCheck size={13} /> : <IconX size={13} />}</span>
                        <span>
                          <span className="req-text">{r.requirement.text}</span>
                          {!r.passed && <span className="req-detail">{r.detail}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <ul className="acceptance-list">
              {level.acceptance.map((a, i) => (
                <li key={i}><span className="accept-box" />{a}</li>
              ))}
            </ul>
          )}
        </>
      )}

      <GroupList />

      {deduped.length > 0 && (
        <>
          <SectionTitle>Diagnostics</SectionTitle>
          <div className="diag-list">
            {deduped.map((d, i) => (
              <button
                key={i}
                type="button"
                className={`diag-row ${d.severity} ${d.nodeId ? 'clickable' : ''}`}
                onClick={d.nodeId ? () => selectOnly(d.nodeId) : undefined}
                title={d.nodeId ? 'Select node on canvas' : undefined}
              >
                <IconAlert size={13} />
                <span>{d.text}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
