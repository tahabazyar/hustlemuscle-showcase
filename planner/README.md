# Workout planner source

The part of Hustle Muscle I wrote, taken from the team's private app.

| File | What it does |
|:--|:--|
| [`utils/planGenerator.js`](utils/planGenerator.js) | Filters exercises, chooses the training split, picks each day's exercises and dates the sessions |
| [`utils/planStorage.js`](utils/planStorage.js) | Saves plans and exercise swaps to Cloud Firestore in one batch |
| [`__tests__/workoutPlanner.test.js`](__tests__/workoutPlanner.test.js) | Tests for both, using made-up data and simulated Firebase |

The other files are small stand-ins so the tests run without the rest of the app.

```bash
npm install
npm test
```
