import { paintField } from "../lib/field";
import type { WeatherField } from "../lib/types";

type WorkerMessage =
  | { type: "field"; field: WeatherField | null }
  | { type: "render"; id: number; timeIndex: number; width: number; height: number };

type WorkerReply = { type: "ready" } | { type: "render"; id: number; painted: boolean; bitmap: ImageBitmap };
type WorkerScope = {
  onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null;
  postMessage: (message: WorkerReply, transfer?: Transferable[]) => void;
};

let field: WeatherField | null = null;
const scope = globalThis as unknown as WorkerScope;
scope.postMessage({ type: "ready" });

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === "field") {
    field = message.field;
    return;
  }
  const canvas = new OffscreenCanvas(message.width, message.height);
  const painted = paintField(canvas as unknown as HTMLCanvasElement, field, message.timeIndex);
  const bitmap = canvas.transferToImageBitmap();
  scope.postMessage({ type: "render", id: message.id, painted, bitmap }, [bitmap]);
};
