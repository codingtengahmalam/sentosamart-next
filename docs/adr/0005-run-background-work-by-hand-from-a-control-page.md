# Run pulls, checks and report runs by hand from a control page

This app is a demo: there are no real store systems, only the simulated one. So there is no scheduler and no background worker. An Admin starts every pull, late-store check and scheduled report run from a control page, and picks a Reference Time that the run treats as "now" (the current time by default). Every time-based rule, such as Late Store, Sales Drop from 10:00 and "yesterday" in a daily report, is evaluated against that Reference Time, so each scenario can be shown without waiting. Production is a single Next.js app plus PostgreSQL on a VPS.

## Considered Options

- **A worker process with a PostgreSQL-backed job queue (pg-boss) on the VPS**: pulls every 15 minutes, reports at 07:00 and retries spread over 30 minutes. Dropped because the demo has no real store systems to pull from on a timer.
- **Vercel Schedules with Workflow SDK**: rejected together with Vercel hosting.

## Consequences

- The PRD's timing targets (an alert within 15 minutes, reports delivered by 08:00 WIB) are out of scope, because nothing runs unless someone presses a button.
- A failed report delivery is retried up to 3 times straight away within the same run instead of over 30 minutes. If all retries fail, the delivery is marked Failed and the BI Lead is emailed.
- Each run is a plain function that takes the Reference Time. Adding a scheduler later means adding another caller that passes the current time, not rewriting the rules.
