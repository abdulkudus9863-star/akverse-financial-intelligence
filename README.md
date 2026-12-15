# akverse-ipo-sync

Timed pinger for the AKVERSE GLOBAL IPO TRACKER background data collection.

The site host cannot run timed jobs. This repository's GitHub Actions workflow calls the live site's sync links every 10 minutes, so deals, India issues and news keep updating in the site database even when nobody has the page open.

The workflow first reads https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=sync and runs the collection steps only when the response contains `"lowWrite":true`. That flag marks the worker that writes only new, changed or removed rows, so an older worker cannot use up the free daily database write allowance.

- Calendar and history: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=run&stage=calendar
- India: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=run&stage=india
- News: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=run&stage=news

Each link does only the work that is due (15 minutes for the current month, 10 minutes for India and news, one older month per hour for history back to last year), so extra calls are harmless. Older history months are stored when someone opens that month on the site.

Check the stored copy, sync state and recent sync logs: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=sync

The workflow also refreshes `heartbeat.txt` about every 20 days, because GitHub disables scheduled workflows after 60 days without repository activity.

To stop the background collection, disable the workflow in the Actions tab (or delete the repository).
