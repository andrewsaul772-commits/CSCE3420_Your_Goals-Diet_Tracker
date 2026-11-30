# Your Goals - Diet Tracker

CSCE 3420 final project by Andrew Saul and Jayden Holleman. A web application for logging food, tracking calories and nutrients, and seeing whether each day meets goals the user defines.

## Features
- **Accounts:** register and log in (passwords are salted and hashed with scrypt).
- **Food log:** add and delete foods with calories, protein, carbs, and fat for any date.
- **Daily summary:** totals, progress bars, and plain-language feedback (for example "protein: 20 short of your goal").
- **Goal day settings:** per nutrient, choose a target and a rule (at or under, at or over, within 10%). Set a target of 0 to ignore a nutrient.
- **Calendar:** each day is colored green (all goals met), yellow (some met), or red (none met). Click a day to view it.
- **Validation and security:** server-side validation, escaped output (no `innerHTML`), per-user data isolation, request size limit.

## Requirements
Node.js 18 or newer. There are no dependencies to install.

## Run
```
npm start
```
Open http://localhost:3000. Set `PORT` to use a different port. Data is saved to `data.json` (created on first run, not committed to Git).

## Test
```
npm test
```
Starts the server on a temporary data file and runs 22 API test cases (registration, login, validation, goals, calendar, deletion, security). It prints a results table and exits with an error code if any test fails.

## Structure
```
server.js          backend: HTTP server, API routes, validation, storage
public/index.html  page structure
public/style.css   styling (light and dark mode)
public/app.js      frontend logic (fetch calls, DOM updates, calendar)
test/api-test.js   automated API tests
```

## API (all JSON; all routes except register and login need `Authorization: Bearer <token>`)
| Method | Route | Purpose |
|---|---|---|
| POST | /api/register, /api/login | create account, get token |
| GET / PUT | /api/goals | read or update goal settings |
| GET / POST | /api/entries | list a day's foods (`?date=`) or add one |
| DELETE | /api/entries/:id | delete a food |
| GET | /api/summary?date= | totals, goal status, feedback |
| GET | /api/calendar?month=YYYY-MM | per-day status for the month |

## Deployment notes (AWS)
The app has no dependencies, so it runs on any Node host such as an EC2 instance (`npm start`). Storage is a JSON file for simplicity; to use a managed database, replace the `db`/`save` code in `server.js` with DynamoDB calls. Never commit credentials; use environment variables.
