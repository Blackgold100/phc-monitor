# PHC Monitor

Field inspection tool for the FMOJ PHC rehabilitation in Bayelsa State. Eight sites, 709 inspection lines, round 1 already loaded.

## Put it online (about 15 minutes)

1. Create a new **private** GitHub repository. Put the contents of this folder at its top level. Keep it private: `data/r1.js` holds round 1 findings and names.
2. In Vercel: Add New, Project, import the repository. Leave the detected settings alone.
3. Under Environment Variables add `SETUP_CODE`, a random phrase of at least 12 characters. Deploy.
4. In the project's **Storage** tab connect two stores:
   - **Upstash Redis**: inspection records
   - **Blob**, with access set to **Private**: photos
5. Redeploy, so the app picks up both stores.
6. Open the site, enter the setup code and create your admin account. This also loads round 1.
7. In People, add each field officer.

Check the free limits for both stores in Vercel. Photos are resized to 1600 px before they are sent, typically a few hundred KB each.

## On each phone

Open the site once with signal and sign in. Use "Add to Home screen". After that it opens, saves and takes photos with no signal, and sends everything when it reconnects. Allow location and camera when asked.

## How a visit works

1. **Start round** on a site. It begins from the last approved round.
2. In **Inspect**, go section by section. Enter a new result, or press **No change** on a line you looked at.
3. A line nobody checked keeps its last verified score and is marked as carried forward. It never counts as checked.
4. **Submit** for review. The app lists anything missing first.
5. An admin approves it or returns it with a note. Approved rounds are locked. An admin can reopen the latest one, with a reason, and it is logged.

## Scoring

Identical to the inspection workbooks: found ÷ required, capped by status; grade C scores 0; sections weighted by lump sum ÷ ₦45,000,000; a line is confirmed at 100 with grade A, or B with the snag cleared. The rules are in `shared/core.js`.

Milestone dates are from the Milestone Work Plan (6 October 2026). Planned progress rises evenly between each milestone's start and end. Dates, and which milestone each item belongs to, can be changed on the Milestones page.

## Backups

Download the Excel workbook for each site after every approved round. Photos stay in Blob storage and are not inside the workbook.
