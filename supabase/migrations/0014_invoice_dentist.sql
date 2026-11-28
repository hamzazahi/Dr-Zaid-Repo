-- ── 0014 Attribute an invoice to the dentist who did the work ────────────────
-- Revenue could not be split per dentist. A treatment records who performed it
-- and a treatment plan records its lead dentist, but the invoice raised from
-- either recorded only the patient and the amount. So a collected payment
-- could not be traced to a doctor, and every per-dentist revenue figure was
-- impossible to produce.
--
-- The invoice now carries the dentist, set when it is raised from a treatment
-- or from a plan phase. Nullable, because an invoice can legitimately have no
-- dentist (a manual charge), and because invoices raised before this migration
-- have none.
--
-- Safe to run more than once.

alter table invoices add column if not exists dentist_id uuid references staff (id);
create index if not exists invoices_dentist_idx on invoices (dentist_id);

-- ── Backfill, conservatively ─────────────────────────────────────────────────
-- An invoice raised from a treatment matches it on patient and amount. Where
-- exactly ONE treatment matches, the attribution is certain and is applied.
-- Where several match, or none, the invoice is left unattributed rather than
-- guessed: money is not worth a coin flip, and an unattributed invoice simply
-- reports as "Unassigned".
with certain as (
  select i.id as invoice_id, (array_agg(distinct t.dentist_id))[1] as dentist_id
  from invoices i
  join treatments t
    on t.patient_id = i.patient_id
   and t.cost = i.total_amount
   and t.dentist_id is not null
  where i.dentist_id is null
  group by i.id
  having count(distinct t.dentist_id) = 1
)
update invoices i
set dentist_id = certain.dentist_id
from certain
where certain.invoice_id = i.id;

-- Plans carry their own lead dentist, and a plan names its invoice directly,
-- so that attribution is exact rather than inferred.
update invoices i
set dentist_id = p.dentist_id
from treatment_plans p
where p.invoice_id = i.id
  and i.dentist_id is null
  and p.dentist_id is not null;

-- Same for a phase of a plan, where each phase has its own invoice.
update invoices i
set dentist_id = p.dentist_id
from plan_phases ph
join treatment_plans p on p.id = ph.plan_id
where ph.invoice_id = i.id
  and i.dentist_id is null
  and p.dentist_id is not null;
