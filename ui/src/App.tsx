import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";
import { RequirementDetail } from "./components/RequirementDetail";
import { RequirementForm } from "./components/RequirementForm";
import { RequirementList } from "./components/RequirementList";
import type { Ledger, Requirement } from "./types";

export function App() {
  const [items, setItems] = useState<Requirement[]>([]);
  const [status, setStatus] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);

  const loadList = useCallback(async (nextStatus = status) => {
    const query = nextStatus ? `?status=${nextStatus}` : "";
    const page = await api<{ items: Requirement[] }>("GET", `/requirements${query}`);
    setItems(page.items);
  }, [status]);

  const loadLedger = useCallback(async (id: string) => {
    const next = await api<Ledger>("GET", `/requirements/${id}/ledger`);
    setLedger(next);
  }, []);

  useEffect(() => {
    void loadList().catch((err: unknown) => setError(message(err)));
  }, [loadList]);

  async function select(id: string) {
    setSelectedId(id);
    setCloseError(null);
    setError(null);
    await loadLedger(id);
  }

  async function run(action: () => Promise<void>, close = false) {
    try {
      setError(null);
      setCloseError(null);
      await action();
      await loadList();
      if (selectedId) await loadLedger(selectedId);
    } catch (err) {
      if (close) setCloseError(message(err));
      throw err;
    }
  }

  return (
    <main>
      <section className="desk">
        <h1>MiniPay</h1>
        <p className="lede">What is owed, what came in, and what can go back.</p>
        {error ? <p className="error" data-testid="form-error">{error}</p> : null}
        <RequirementForm
          onError={(err) => setError(message(err))}
          onCreate={async (input) => {
            setError(null);
            const created = await api<Requirement>("POST", "/requirements", input);
            await loadList();
            await select(created.id);
          }}
        />
        <RequirementList
          items={items}
          selectedId={selectedId}
          status={status}
          onStatus={(next) => {
            setStatus(next);
            const shown = ledger?.requirement;
            if (selectedId && next && shown && shown.id === selectedId && shown.status !== next) {
              setSelectedId(null);
              setLedger(null);
              setCloseError(null);
            }
            void loadList(next).catch((err: unknown) => setError(message(err)));
          }}
          onSelect={(id) => void select(id).catch((err: unknown) => setError(message(err)))}
        />
      </section>
      {ledger && selectedId ? (
        <RequirementDetail
          ledger={ledger}
          closeError={closeError}
          onPatch={(amountMinor) => run(() => api("PATCH", `/requirements/${selectedId}`, { amountMinor }))}
          onClose={() => run(() => api("POST", `/requirements/${selectedId}/close`), true)}
          onReopen={() => run(() => api("POST", `/requirements/${selectedId}/reopen`))}
          onCreatePayment={(amountMinor) => run(() => api("POST", `/requirements/${selectedId}/payments`, { amountMinor }))}
          onPayment={(id, action) => run(() => api("POST", `/payments/${id}/${action}`))}
          onCreateRefund={(amountMinor) => run(() => api("POST", `/requirements/${selectedId}/refunds`, { amountMinor }))}
          onRefund={(id, action) => run(() => api("POST", `/refunds/${id}/${action}`))}
        />
      ) : (
        <section className="ledger">
          <p className="lede">Select a requirement to see the book.</p>
        </section>
      )}
    </main>
  );
}

function message(err: unknown): string {
  if (err instanceof ApiError || err instanceof Error) return err.message;
  return "Request failed";
}
