/**
 * Custom wire (edge) component — orthogonal A* routing with rounded bends
 * and crossing bridges (spec §7.4/§7.5), event/branch labels, and a flowing
 * highlight while a transition fires during simulation (§11.3).
 *
 * Routes come from the shared route store (wireRouting.ts); this component
 * falls back to xyflow's smoothstep path if a route isn't ready yet.
 */

import { memo, useCallback } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import { useEditorStore, type FEdge } from './store';
import { useWireRoutes } from './wireRouting';

export const WireEdge = memo(({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<FEdge>) => {
  const isActive = useEditorStore((s) => s.playback.active && s.playback.activeEdgeIds.includes(id));
  const routed = useWireRoutes((s) => s.routes[id]);
  const setEdgeWaypoints = useEditorStore((s) => s.setEdgeWaypoints);
  const waypoints = data?.waypoints ?? [];

  /* Waypoint handles (§7.4 manual waypoint mode): drag updates the edge's
     waypoint list in flow coordinates; ignore when nothing moved. */
  const onWaypointDrag = useCallback(
    (index: number, e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startY = e.clientY;
      const base = waypoints[index];
      let moved = false;
      const zoom = (() => {
        const el = target.closest('.react-flow__viewport') as HTMLElement | null;
        const m = el?.style.transform.match(/scale\(([\d.]+)\)/);
        return m ? Number(m[1]) || 1 : 1;
      })();
      const move = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / zoom;
        const dy = (ev.clientY - startY) / zoom;
        if (!moved && Math.hypot(dx, dy) < 2) return;
        moved = true;
        const next = waypoints.map((w, i) =>
          i === index ? { x: Math.round((base.x + dx) / 16) * 16, y: Math.round((base.y + dy) / 16) * 16 } : w,
        );
        setEdgeWaypoints(id, next);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    },
    [id, setEdgeWaypoints, waypoints],
  );

  const [fallbackPath, fallbackLabelX, fallbackLabelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 14,
    offset: 28,
  });

  const path = routed?.path ?? fallbackPath;
  const labelX = routed?.labelX ?? fallbackLabelX;
  const labelY = routed?.labelY ?? fallbackLabelY;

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
      {isActive && (
        /* §11.3 restrained particle pulse travelling the wire to the target */
        <circle r={3.2} className="wire-pulse">
          <animateMotion dur="0.7s" repeatCount="indefinite" path={path} />
        </circle>
      )}
      {(selected || waypoints.length > 0) &&
        waypoints.map((w, i) => (
          <EdgeLabelRenderer key={i}>
            <div
              className="wire-waypoint"
              style={{ transform: `translate(-50%, -50%) translate(${w.x}px, ${w.y}px)` }}
              onPointerDown={(e) => onWaypointDrag(i, e)}
              title="Drag to move waypoint"
              role="button"
              aria-label={`Waypoint ${i + 1}`}
            />
          </EdgeLabelRenderer>
        ))}
      {selected && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="wire-add-waypoint"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY + 26}px)` }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setEdgeWaypoints(id, [
                ...waypoints,
                { x: Math.round(labelX / 16) * 16, y: Math.round((labelY + 40) / 16) * 16 },
              ]);
            }}
            title="Add routing waypoint"
            aria-label="Add routing waypoint"
          >
            +
          </button>
        </EdgeLabelRenderer>
      )}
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
