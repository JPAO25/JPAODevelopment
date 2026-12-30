# ADR-0006 (Proposed): keep every clinic's appointments in one shared table

**The charter's ranking:** 1. Privacy (one clinic never sees another's patients). 2. Availability. 3. Cost.

## Decision

1. Move from one store per clinic to one table for all clinics, with a `clinic_id` column.
2. Each query adds `where clinic_id = …`. The report builder, which lets staff write their own filters, reads the table directly.
3. It saves about 40 a month in fees.

## Consequences

Simpler to run. A mistake in a filter could show another clinic's appointments; staff are told to be careful.
