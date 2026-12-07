import { formatMinor } from "@money";
import type { Requirement } from "../types";

export function RequirementList({
  items,
  selectedId,
  status,
  onStatus,
  onSelect,
}: {
  items: Requirement[];
  selectedId: string | null;
  status: string;
  onStatus: (status: string) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <div>
      <label>
        Status
        <select value={status} onChange={(event) => onStatus(event.target.value)}>
          <option value="">All</option>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </select>
      </label>
      <div className="list">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={item.id === selectedId ? "true" : undefined}
            data-testid={`requirement-${item.id}`}
            onClick={() => onSelect(item.id)}
          >
            {item.customerReference} · {formatMinor(item.amountMinor, item.currency)} · {item.status}
          </button>
        ))}
      </div>
    </div>
  );
}
