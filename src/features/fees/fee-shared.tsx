"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Field } from "@/components/app/field";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { students, type StudentRow } from "@/lib/api/people";
import { formatMoney } from "@/lib/format";
import { fromPaisa, toPaisa } from "@/lib/money";
import { cn } from "@/lib/utils";
import { searchSnapshot, snapshotOf } from "@/lib/offline/fees";
import { browserOffline, isNetworkError } from "@/lib/offline/queue";

/** Search a student by name, GR number, father's name or phone and pick one. */
export function StudentPicker({
  id,
  selected,
  onSelect,
  label = "Find student",
}: {
  id: string;
  selected: StudentRow | null;
  onSelect: (student: StudentRow | null) => void;
  label?: string;
}) {
  const [q, setQ] = useState("");
  const queryClient = useQueryClient();
  const results = useQuery({
    queryKey: ["students", "pick", q],
    queryFn: async () => {
      // No internet: search the students kept on this device for the fee counter
      const offline = () => {
        const snapshot = snapshotOf(queryClient);
        if (!snapshot) return null;
        const items = searchSnapshot(snapshot, q);
        return { items, page: 0, size: items.length, totalItems: items.length, totalPages: 1 } as Awaited<ReturnType<typeof students.list>>;
      };
      if (browserOffline()) {
        const found = offline();
        if (found) return found;
      }
      try {
        return await students.list({ q, status: "ALL", size: 10 });
      } catch (error) {
        const found = isNetworkError(error) ? offline() : null;
        if (found) return found;
        throw error;
      }
    },
    enabled: q.trim().length >= 2,
    networkMode: "always",
  });
  return (
    <div className="flex flex-col gap-2">
      <Field id={id} label={label} hint="Name, GR no., father's name or phone (at least 2 characters)">
        <Input
          id={id}
          value={q}
          autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // Enter picks the student when the search found exactly one (GR no. typed at the counter)
            const items = results.data?.items ?? [];
            if (e.key === "Enter" && items.length === 1) {
              e.preventDefault();
              onSelect(items[0]);
              setQ("");
            }
          }}
        />
      </Field>
      {q.trim().length >= 2 && (
        <ul className="flex max-h-56 flex-col overflow-auto rounded-md border" aria-label="Matching students">
          {results.isPending ? (
            <li className="p-2 text-sm text-muted-foreground">Searching…</li>
          ) : (results.data?.items ?? []).length === 0 ? (
            <li className="p-2 text-sm text-muted-foreground">No student found</li>
          ) : (
            results.data?.items.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={selected?.id === s.id}
                  className={cn(
                    "flex w-full flex-wrap gap-x-3 px-2 py-1.5 text-left text-sm hover:bg-muted",
                    selected?.id === s.id && "bg-muted font-medium",
                  )}
                  onClick={() => {
                    onSelect(s);
                    setQ("");
                  }}
                >
                  <span>{s.name}</span>
                  <span className="text-muted-foreground">GR {s.grNo}</span>
                  <span className="text-muted-foreground">{s.className ? `${s.className} - ${s.sectionName}` : "Left"}</span>
                  <span className="text-muted-foreground">{s.fatherName}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      {selected && (
        <p className="text-sm">
          Selected: <strong>{selected.name}</strong> (GR {selected.grNo})
        </p>
      )}
    </div>
  );
}

/** Money with a colour: owed (red), nothing due (muted) or credit (green, for negative balances). */
export function Balance({ value }: { value: string | null | undefined }) {
  const p = toPaisa(value ?? "0");
  if (p === 0n) return <span className="text-muted-foreground">{formatMoney("0")}</span>;
  if (p < 0n) return <span className="text-emerald-700 dark:text-emerald-400">{formatMoney(fromPaisa(-p))} credit</span>;
  return <span className="font-medium text-destructive">{formatMoney(value)}</span>;
}

export function BillStatus({ status }: { status?: string }) {
  const labels: Record<string, string> = { PAID: "Paid", PARTIAL: "Part paid", UNPAID: "Unpaid", CANCELLED: "Cancelled" };
  const variant = status === "PAID" ? "default" : status === "UNPAID" ? "destructive" : "secondary";
  return <Badge variant={variant}>{labels[status ?? ""] ?? status}</Badge>;
}

export function RequestStatus({ status }: { status?: string }) {
  const variant = status === "APPROVED" ? "default" : status === "PENDING" ? "outline" : "secondary";
  const labels: Record<string, string> = { APPROVED: "Approved", PENDING: "Waiting for approval", REJECTED: "Rejected", ENDED: "Ended" };
  return <Badge variant={variant}>{labels[status ?? ""] ?? status}</Badge>;
}
