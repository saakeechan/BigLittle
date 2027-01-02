# Reviewing study group reports

Use the Supabase SQL Editor as a project administrator. The app does not grant review access to organizers. After installing `study_groups.sql`, run this query to see outstanding reports.

```sql
select * from biglittle.study_review_queue;
```

Groups with at least two distinct reporters are flagged and appear first. Single reports are also reviewable. Each account can submit one report per group. Treat feedback as unverified user text. Review the group and the evidence before deciding.

Replace 123 with the group ID and run **one** decision. Both decisions resolve all pending reports for the group.

```sql
select biglittle.review_study_group(123, 'dismiss');
```

```sql
select biglittle.review_study_group(123, 'confirm');
```

Dismissal leaves the group unchanged. Confirmation closes the group, removes access to its chat and records one violation against the organizer. Organizers can close groups themselves, but this does not clear pending reports. Closing preserves the records.

Two confirmed violations on different groups within 90 days pause creation and activation for 30 days from the latest confirmation. Joining other groups remains available. Reports alone never suspend access.

An organizer can run three active groups at a time. An active group has a scheduled time and at least two accepted members. Forming groups are excluded. At the cap, creation and activation are blocked until an active group closes or stops being active.
