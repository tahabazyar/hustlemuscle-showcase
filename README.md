# Hustle Muscle

A mobile fitness app developed by a four-person team at Auckland University of Technology. The app brings workout planning, session logging and diet tracking together. This case study follows the workout planner from a user's training preferences to a weekly programme.

<p align="center">
  <img src="docs/images/demo.gif" alt="Demo: sign-up, onboarding, generating a plan, swapping an exercise and logging the workout" width="320">
</p>

## See it working

| Set a goal | Home | Generated plan |
|:--:|:--:|:--:|
| <img src="docs/images/goal.png" alt="Choosing a fitness goal during onboarding" width="240"> | <img src="docs/images/home.png" alt="Home screen with workout and meal planner" width="240"> | <img src="docs/images/plan.png" alt="Generated 12-week muscle gain programme" width="240"> |
| **Next workout** | **Workout log** | **Exercise guide** |
| <img src="docs/images/today.png" alt="Next scheduled workout" width="240"> | <img src="docs/images/log.png" alt="Logging reps and weight" width="240"> | <img src="docs/images/details.png" alt="Photos and step-by-step instructions for an exercise" width="240"> |

These were captured from the app's own screens running in a browser through React Native Web. The account and database are simulated with a made-up user; the exercises and their photos come from the public [free-exercise-db](https://github.com/yuhonas/free-exercise-db).

## My contribution · Taha Bazyar

I developed the workout planner and its mobile interface. My part of the project was deciding which exercises belong in each session given the user's goal, experience, equipment and available training days. I also worked on saving the generated sessions so the user could return to their programme.

## How the planner chooses exercises

Suppose an intermediate user trains three days a week and has access to a limited set of machines. A strict match on experience, equipment and muscle group can leave a session with too few exercises. I refined the selection logic to consider suitable lower-experience exercises and secondary muscle matches when the first choices run short. Equipment still constrains the selection.

```mermaid
flowchart TD
    A["Goal, experience, equipment and training days"] --> B["Choose a weekly split"]
    B --> C["Find suitable exercises for each session"]
    C --> D{"Enough primary muscle matches?"}
    D -->|Yes| E["Select exercises"]
    D -->|No| F["Consider secondary muscle matches"]
    F --> E
    E --> G["Remove repeated exercise IDs and schedule sessions"]
```

An exercise can match more than one muscle group. I added a check on exercise IDs so that one movement does not appear twice in the same session. When suitable options still run short, the planner can return a smaller session with a warning.

Users can swap any exercise for another that trains the same muscle with their equipment. The swap carries through to the upcoming dates in the workout log, while completed workouts stay as they were.

## Read the code

The [planner source and its tests](planner/) are in this repository: start with [`planGenerator.js`](planner/utils/planGenerator.js).

## Technology and verification

The team built the mobile app with **React Native and Expo**. The planner uses the signed-in user's preferences to select exercises, schedules the sessions and saves session data to **Cloud Firestore**.

The exercise selection is a plain function with no database or network access, so it can be tested on its own. Automated tests cover the three, four and five day splits, the preference for the user's own experience level, repeated exercises, saving and re-generating a plan, and swapping an exercise. They run against made-up data with simulated Firebase services, so they do not test the live database.

## Team credit

Hustle Muscle was a collaborative AUT software development project. My individual contribution described here covers workout planning. The wider app, including onboarding, authentication, diet tracking and workout logging, reflects the team's combined work, and several of the screens shown above were built by my teammates. The full app's source is private because it is shared team work.

[Taha Bazyar's engineering profile](https://github.com/tahabazyar)
