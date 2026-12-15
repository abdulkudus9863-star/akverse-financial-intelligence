# akverse-ipo-sync

Timed pinger for the AKVERSE GLOBAL IPO TRACKER background data collection.

The site host cannot run timed jobs. This repository's GitHub Actions workflow calls the live site's sync links every 10 minutes, so deals, India issues and news keep updating in the site database even when nobody has the page open.

- Calendar and history: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=run&stage=calendar
- India: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=run&stage=india
- News: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=run&stage=news

Each link does only the work that is due (15 minutes for the current month, 10 minutes for India and news, up to two older months per calendar call back to 2000), so extra calls are harmless.

Check the stored copy, sync state and recent sync logs: https://akverse-trading-1lvlu5.freebuff.site/api/ipo?view=sync

The workflow also refreshes `heartbeat.txt` about every 20 days, because GitHub disables scheduled workflows after 60 days without repository activity.

To stop the background collection, disable the workflow in the Actions tab (or delete the repository).
