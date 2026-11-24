import { paintField, type PaintBuffers } from "../lib/field";
import type { WeatherField } from "../lib/types";

type WorkerMessage =
  | { type: "field"; fieldId: number; field: WeatherField | null }
  | { type: "render"; id: number; fieldId: number; timeIndex: number; width: number; height: number }
  | { type: "prewarm"; fieldId: number; timeIndex: number; width: number; height: number };

type WorkerReply =
  | { type: "ready" }
  | { type: "render"; id: number; fieldId: number; timeIndex: number; painted: boolean; bitmap: ImageBitmap }
  | { type: "prewarmed"; fieldId: number; timeIndex: number; painted: boolean; bitmap: ImageBitmap };

type WorkerScope = {
  onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null;
  postMessage: (message: WorkerReply, transfer?: Transferable[]) => void;
};

let field: WeatherField | null = null;
let currentFieldId = 0;
let canvas: OffscreenCanvas | null = null;
const buffers: { current: PaintBuffers | null } = { current: null };

const scope = globalThis as unknown as WorkerScope;
scope.postMessage({ type: "ready" });

function renderFrame(width: number, height: number, timeIndex: number): { painted: boolean; bitmap: ImageBitmap } {
  if (!canvas || canvas.width !== width || canvas.height !== height) {
    canvas = new OffscreenCanvas(width, height);
  }
  const painted = paintField(canvas as unknown as HTMLCanvasElement, field, timeIndex, buffers);
  const bitmap = canvas.transferToImageBitmap();
  return { painted, bitmap };
}

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === "field") {
    currentFieldId = message.fieldId;
    field = message.field;
    return;
  }
  if (message.fieldId !== currentFieldId) return;
  if (message.type === "render") {
    const { painted, bitmap } = renderFrame(message.width, message.height, message.timeIndex);
    scope.postMessage(
      { type: "render", id: message.id, fieldId: message.fieldId, timeIndex: message.timeIndex, painted, bitmap },
      [bitmap],
    );
    return;
  }
  if (message.type === "prewarm") {
    const { painted, bitmap } = renderFrame(message.width, message.height, message.timeIndex);
    scope.postMessage(
      { type: "prewarmed", fieldId: message.fieldId, timeIndex: message.timeIndex, painted, bitmap },
      [bitmap],
    );
  }
};
