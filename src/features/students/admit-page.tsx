"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CloudOff } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/app/field";
import { PageHeader } from "@/components/app/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api/client";
import { fees, newKey } from "@/lib/api/fees";
import { students, type FamilyRow, type Student } from "@/lib/api/people";
import { P } from "@/lib/permissions";
import { AdmissionProposal } from "@/features/fees/student-fees";
import { saveOrQueue } from "@/lib/offline/save";
import { emptyFamily, familyBody, FamilyForm } from "@/features/families/family-form";
import { FamilyPicker, findFamilies } from "@/features/families/family-picker";
import { OfflinePaymentDone, PaymentDone, PaymentForm, type Done } from "@/features/fees/collect-page";
import { Spinner } from "@/components/app/spinner";
import { SectionSelect, today, useCan, useClasses, sectionOptions } from "@/features/people/shared";
import { useSyncState } from "@/features/shell/offline-bar";
import { GrNumberNote } from "./gr-number-note";
import { studentBody, StudentForm, studentFrom } from "./student-form";

/** Digits of a Pakistani mobile in one form (0300…), for matching the same family. */
function mobileDigits(raw: string | undefined | null) {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.startsWith("92") && d.length === 12) return `0${d.slice(2)}`;
  return d;
}

/**
 * Direct admission without an enquiry (FR 5.1). Enquiries are enrolled from their own page.
 * Without internet the admission is kept on this device and sent later (GR number given then); a brother or sister
 * admitted offline into the same new family joins it once the first admission is sent.
 */
export function AdmitPage() {
  const queryClient = useQueryClient();
  const sync = useSyncState();
  const classes = useClasses();
  const [student, setStudent] = useState(studentFrom());
  const [sectionId, setSectionId] = useState<number | "">("");
  const [admissionDate, setAdmissionDate] = useState(today);
  const [step, setStep] = useState<"mobile" | "child">("mobile");
  const [familyMode, setFamilyMode] = useState<"existing" | "new">("new");
  const [family, setFamily] = useState<FamilyRow | null>(null);
  const [newFamily, setNewFamily] = useState(emptyFamily());
  const [kept, setKept] = useState<{ name: string; section: string } | null>(null);
  const [admitted, setAdmitted] = useState<Student | null>(null);

  const body = {
    student: studentBody(student),
    sectionId: Number(sectionId),
    admissionDate,
    familyId: familyMode === "existing" ? (family?.id ?? undefined) : undefined,
    newFamily: familyMode === "new" ? familyBody(newFamily) : undefined,
  };
  const bodyKey = JSON.stringify(body);
  // One key per distinct admission: sending it again (after a dropped connection) never admits the child twice.
  const idempotencyKey = useMemo(() => newKey(), [bodyKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A brother or sister already admitted offline into a new family with the same father's mobile
  const phone = familyMode === "new" ? mobileDigits(body.newFamily?.fatherPhone) : "";
  const siblingOffline =
    phone.length >= 10
      ? sync.changes.find(
          (c) =>
            c.kind === "admission" &&
            c.state === "waiting" &&
            !c.meta?.familyFrom &&
            mobileDigits((c.body as { newFamily?: { fatherPhone?: string } }).newFamily?.fatherPhone) === phone,
        )
      : undefined;
  const sectionLabel = sectionOptions(classes.data).find((s) => s.id === sectionId)?.label ?? "";

  const admit = useMutation({
    mutationFn: () =>
      saveOrQueue(() => students.admit(body, idempotencyKey), {
        kind: "admission",
        label: `Admission · ${student.name} · ${sectionLabel}`,
        method: "POST",
        path: "/students",
        body,
        idempotencyKey,
        meta: { familyFrom: siblingOffline?.id },
      }),
    onSuccess: (saved) => {
      if (!saved.sent) {
        setKept({ name: student.name, section: sectionLabel });
        return;
      }
      const s = saved.result;
      void queryClient.invalidateQueries({ queryKey: ["students"] });
      void queryClient.invalidateQueries({ queryKey: ["families"] });
      toast.success(`${s.details?.name} admitted with GR no. ${s.grNo}`);
      setAdmitted(s);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });


  const reset = () => {
    setKept(null);
    setAdmitted(null);
    setStudent(studentFrom());
    setFamily(null);
    setNewFamily(emptyFamily());
    setFamilyMode("new");
    setStep("mobile");
  };

  // The first step decides the family, before anything about the child is typed
  const chooseFamily = (chosen: FamilyRow | null, mobile: string) => {
    setFamily(chosen);
    setFamilyMode(chosen ? "existing" : "new");
    setNewFamily({ ...newFamily, fatherPhone: chosen ? "" : mobile });
    setStep("child");
  };

  // Right after admission: the bill, then the money, without leaving the page. Each is saved on its own,
  // so a failure here never admits the child twice.
  if (admitted) {
    return <AdmittedFees student={admitted} onAnother={reset} />;
  }

  if (kept) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="New admission" />
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            <Alert>
              <CloudOff aria-hidden />
              <AlertTitle>
                Saved on this device: {kept.name} for {kept.section}
              </AlertTitle>
              <AlertDescription>
                There is no internet. The admission will be sent automatically when the connection is back; the GR number
                and the family&apos;s welcome SMS come then. It will never be admitted twice.
              </AlertDescription>
            </Alert>
            <div className="flex flex-wrap gap-2">
              <Button onClick={reset}>
                Admit another student
              </Button>
              <Button variant="outline" render={<Link href="/app/students" />}>
                Students
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const header = (
    <PageHeader
      title="New admission"
      description={step === "mobile" ? "Step 1 of 3: the father's mobile" : "Step 2 of 3: the child"}
      actions={
        <Button variant="outline" render={<Link href="/app/students" />}>
          Cancel
        </Button>
      }
    />
  );

  if (step === "mobile") {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <MobileStep initial={newFamily.fatherPhone} onChoose={chooseFamily} />
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        admit.mutate();
      }}
    >
      {header}
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {family ? (
              <>
                Family: <strong>{family.fatherName ?? family.motherName}</strong> ({family.familyNo})
              </>
            ) : (
              <>New family{newFamily.fatherPhone && `: ${newFamily.fatherPhone}`}</>
            )}
            <Button type="button" variant="link" size="sm" onClick={() => setStep("mobile")}>
              Change
            </Button>
          </p>
          {!family && (
            <Field id="adm-fam-father" label="Father's name">
              <Input
                id="adm-fam-father"
                maxLength={200}
                value={newFamily.fatherName}
                onChange={(e) => setNewFamily({ ...newFamily, fatherName: e.target.value })}
              />
            </Field>
          )}
          <StudentForm idPrefix="adm" value={student} onChange={setStudent} short />
          <Field id="adm-section" label="Class and section">
            <SectionSelect id="adm-section" required value={sectionId} onChange={setSectionId} />
          </Field>
          <details>
            <summary className="cursor-pointer py-2 text-sm font-medium text-primary">
              {family ? "Admission date and GR number" : "More about the family, admission date and GR number"}
            </summary>
            <div className="flex flex-col gap-4 pt-2">
              {!family && <FamilyForm idPrefix="adm-fam" value={newFamily} onChange={setNewFamily} compact withoutFather />}
              <Field id="adm-date" label="Admission date">
                <Input id="adm-date" type="date" required value={admissionDate} onChange={(e) => setAdmissionDate(e.target.value)} />
              </Field>
              <GrNumberNote />
            </div>
          </details>
          {siblingOffline && (
            <p className="text-sm text-primary" role="status">
              Same father&apos;s mobile as an admission saved on this device ({siblingOffline.label.split(" · ")[1]}): both
              children will be in one family when they are sent.
            </p>
          )}
          <Button type="submit" size="lg" disabled={admit.isPending || sectionId === ""}>
            {admit.isPending && <Spinner />}
            {admit.isPending ? "Admitting…" : "Admit student"}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

/** Finds brothers and sisters by the father's mobile. A match is only offered: a shared number must not mix families. */
function MobileStep({ initial, onChoose }: { initial: string; onChoose: (family: FamilyRow | null, mobile: string) => void }) {
  const [mobile, setMobile] = useState(initial);
  const [byName, setByName] = useState(false);
  const queryClient = useQueryClient();
  const digits = mobileDigits(mobile);
  const complete = digits.length === 11;
  const found = useQuery({
    queryKey: ["families", "by-mobile", digits],
    queryFn: () => findFamilies(queryClient, digits),
    enabled: complete,
    networkMode: "always",
  });
  const matches = complete ? (found.data?.items ?? []) : [];
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // With matches the clerk has to pick one of the buttons, so Enter does nothing
        if (complete && !found.isFetching && matches.length === 0) onChoose(null, mobile);
      }}
    >
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <Field id="adm-mobile" label="Father's mobile" hint="e.g. 0300 1234567">
            <Input id="adm-mobile" inputMode="tel" autoComplete="off" autoFocus maxLength={30} value={mobile} onChange={(e) => setMobile(e.target.value)} />
          </Field>
          {complete && found.isFetching && (
            <p className="text-sm text-muted-foreground" role="status">
              Looking for brothers and sisters…
            </p>
          )}
          {complete && found.isError && (
            <p className="text-sm text-destructive" role="alert">
              Could not check for brothers and sisters: {errorMessage(found.error)}
            </p>
          )}
          {matches.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">This number is already here. Is it the same family?</p>
              {matches.map((f) => (
                <Button key={f.id} type="button" size="lg" className="h-auto justify-start py-2 text-left whitespace-normal" onClick={() => onChoose(f, mobile)}>
                  Yes: {f.fatherName ?? f.motherName} ({f.familyNo}), {f.children} studying
                </Button>
              ))}
              <Button type="button" variant="outline" size="lg" onClick={() => onChoose(null, mobile)}>
                No, this is a new family
              </Button>
            </div>
          ) : (
            <Button type="submit" size="lg" disabled={!complete || found.isFetching}>
              Next
            </Button>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="link" size="sm" onClick={() => onChoose(null, "")}>
              No mobile number
            </Button>
            <Button type="button" variant="link" size="sm" onClick={() => setByName(!byName)}>
              Find the family by name instead
            </Button>
          </div>
          {byName && <FamilyPicker id="adm-family" selected={null} onSelect={(f) => f && onChoose(f, mobile)} />}
        </CardContent>
      </Card>
    </form>
  );
}

function AdmittedFees({ student, onAnother }: { student: Student; onAnother: () => void }) {
  const can = useCan();
  const familyId = student.family?.id;
  const [done, setDone] = useState<Done | null>(null);
  const canBill = can(P.FEES_BILL_GENERATE);
  // Same query as the proposal card, so the money is asked for only once the bill is made
  const proposal = useQuery({
    queryKey: ["fees", "admission-proposal", student.id],
    queryFn: () => fees.admissionProposal(student.id ?? 0),
    enabled: canBill,
  });
  const billFirst = canBill && (proposal.data ?? []).length > 0;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="New admission" description="Step 3 of 3: the fee" />
      <Alert>
        <CheckCircle2 aria-hidden />
        <AlertTitle>
          {student.details?.name} admitted — GR no. {student.grNo}
        </AlertTitle>
        <AlertDescription>
          {can(P.FEES_PAYMENT_ADD) ? "Now take the fee, or leave it for later." : "The fee is taken at the fee counter."}
        </AlertDescription>
      </Alert>
      {canBill && <AdmissionProposal studentId={student.id ?? 0} />}
      {familyId && can(P.FEES_PAYMENT_ADD) && !billFirst && !(canBill && proposal.isPending) &&
        (done ? (
          "payment" in done ? (
            <PaymentDone payment={done.payment} onNext={onAnother} nextLabel="Admit another student" />
          ) : (
            <OfflinePaymentDone amount={done.amount} who={done.who} onNext={onAnother} nextLabel="Admit another student" />
          )
        ) : (
          <PaymentForm familyId={familyId} student={null} onDone={setDone} />
        ))}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" render={<Link href={`/app/students/${student.id}`} />}>
          Open student profile
        </Button>
        {!done && (
          <Button variant="outline" onClick={onAnother}>
            Admit another student
          </Button>
        )}
      </div>
    </div>
  );
}
