/**
 * Custom wire (edge) component — orthogonal routing with rounded bends
 * (spec §7.4/§7.5), event/branch labels, and a flowing highlight while a
 * transition fires during simulation (§11.3). Full A* obstacle routing is
 * a later phase; smoothstep paths keep wires readable in the slice.
 */

import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import { useEditorStore, type FEdge } from './store';

export const WireEdge = memo(({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<FEdge>) => {
  const isActive = useEditorStore((s) => s.playback.active && s.playback.activeEdgeIds.includes(id));
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 14,
    offset: 28,
  });

  const isFalse = data?.branch === 'false';
  const baseColor = isFalse ? '#b0574a' : '#7b8894';
  const stroke = isActive ? '#0d9488' : selected ? '#334155' : baseColor;
  const label = data?.branch ? (data.branch === 'true' ? 'True' : 'False') : data?.event;
  // Arrow markers are defined once in EditorScreen (hidden SVG defs) so the
  // arrow can recolor with the wire's state.
  const markerId = isActive
    ? 'fsm-arrow-active'
    : selected
      ? 'fsm-arrow-selected'
      : isFalse
        ? 'fsm-arrow-false'
        : 'fsm-arrow';

  return (
    <>
      <g className={isActive ? 'wire-active' : undefined}>
        <BaseEdge
          path={path}
          markerEnd={markerId}
          style={{ stroke, strokeWidth: isActive ? 3 : selected ? 2.6 : 2 }}
        />
      </g>
      {label && (
        <EdgeLabelRenderer>
          <div
            className={`wire-label ${data?.branch ? `branch-${data.branch}` : 'event'}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const edgeTypes = { wire: WireEdge };
