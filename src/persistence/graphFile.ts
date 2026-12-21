/**
 * Graph file import/export (spec §4.2, §17.4).
 *
 * Export writes the versioned EditorGraph JSON (the same shape persisted in
 * localStorage). Import re-validates the document with Zod and only accepts
 * a structurally sane graph; callers then layer catalog/certification checks
 * (store.importGraph) and treat the payload as untrusted data.
 */

import { z } from 'zod';
import type { EditorGraph } from '../fsm/model/types';

const nodeKind = z.enum(['start', 'state', 'condition', 'action', 'end']);

const guardSchema: z.ZodTypeAny = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('always') }),
    z.object({ kind: z.literal('var'), name: z.string() }),
    z.object({
      kind: z.literal('cmp'),
      target: z.enum(['var', 'output', 'payload']),
      name: z.string(),
      op: z.enum(['==', '!=', '<', '<=', '>', '>=']),
      value: z.union([z.boolean(), z.number(), z.string()]),
    }),
    z.object({ kind: z.literal('not'), expr: guardSchema }),
    z.object({ kind: z.enum(['and', 'or']), exprs: z.array(guardSchema) }),
  ]),
);

const scalar = z.union([z.boolean(), z.number(), z.string()]);

const actionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('setOutput'), output: z.string(), value: z.boolean() }),
  z.object({ kind: z.literal('setVar'), variable: z.string(), value: scalar }),
  z.object({ kind: z.literal('increment'), variable: z.string(), by: z.number().optional() }),
  z.object({ kind: z.literal('decrement'), variable: z.string(), by: z.number().optional() }),
  z.object({ kind: z.literal('emit'), event: z.string() }),
  z.object({ kind: z.literal('startTimer'), timer: z.string(), duration: z.number() }),
  z.object({ kind: z.literal('cancelTimer'), timer: z.string() }),
  z.object({ kind: z.literal('reserveResource'), resource: z.string() }),
  z.object({ kind: z.literal('releaseResource'), resource: z.string() }),
  z.object({ kind: z.literal('recordResult'), result: z.string() }),
  z.object({ kind: z.literal('log'), message: z.string() }),
]);

export const graphFileSchema = z.object({
  version: z.literal(1),
  nodes: z
    .array(
      z.object({
        id: z.string(),
        type: nodeKind,
        position: z.object({ x: z.number(), y: z.number() }),
        data: z
          .object({
            kind: nodeKind,
            name: z.string(),
            description: z.string().optional(),
            locked: z.boolean().optional(),
            entryActions: z.array(actionSchema).optional(),
            exitActions: z.array(actionSchema).optional(),
            guard: guardSchema.optional(),
            action: actionSchema.optional(),
            outcome: z.enum(['success', 'failure', 'cancelled']).optional(),
          })
          .passthrough(),
      }),
    )
    .max(2000),
  edges: z
    .array(
      z
        .object({
          id: z.string(),
          source: z.string(),
          target: z.string(),
          sourceHandle: z.union([z.string(), z.null()]).optional(),
          targetHandle: z.union([z.string(), z.null()]).optional(),
          data: z
            .object({
              event: z.string().optional(),
              branch: z.enum(['true', 'false']).optional(),
              waypoints: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
            })
            .optional(),
        })
        .passthrough(),
    )
    .max(4000),
});

export function parseGraphFile(text: string): { graph: EditorGraph | null; error: string | null } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { graph: null, error: 'That file is not valid JSON.' };
  }
  const parsed = graphFileSchema.safeParse(raw);
  if (!parsed.success) {
    return { graph: null, error: 'That file is not a valid FSM Architect graph.' };
  }
  return { graph: parsed.data as unknown as EditorGraph, error: null };
}

export function serializeGraphFile(graph: EditorGraph): string {
  return JSON.stringify(graph, null, 2);
}

/** Trigger a browser download of the graph JSON. */
export function downloadGraphFile(graph: EditorGraph, fileName: string): void {
  try {
    const blob = new Blob([serializeGraphFile(graph)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  } catch {
    /* download is best-effort */
  }
}

/** Open the native file picker and resolve with the chosen file's text. */
export function pickGraphFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsText(file);
    };
    input.click();
  });
}
