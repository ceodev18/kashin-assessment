import type { Tx } from "../db/client.js";
import { newId } from "../domain/ids.js";
import { insertEvent } from "../repositories/events.js";

export function record(
  tx: Tx,
  aggregateType: string,
  aggregateId: string,
  type: string,
  payload: unknown,
  createdAt: string,
): void {
  insertEvent(tx, {
    id: newId("evt"),
    aggregateType,
    aggregateId,
    type,
    payloadJson: JSON.stringify(payload),
    createdAt,
  });
}
