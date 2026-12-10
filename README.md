# Hustle Muscle

A mobile fitness app developed by a four-person team at Auckland University of Technology. The app brings workout planning, session logging and diet tracking together. This case study follows the workout planner from a user's training preferences to a weekly programme.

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

![First push session in the generated strength programme](docs/images/planner.png)

I developed the workout planner and its interface in a four-person AUT project. For a synthetic intermediate user training three days a week with a resistance band, the planner generated a 12-week strength programme. The screenshot shows the first day’s push exercises.

Captured from the Release planner screen rendered with React Native Web. The exercise catalogue, account and Firebase services were simulated.

## Technology and verification

The team built the mobile app with **React Native and Expo**. The planner uses the signed-in user's preferences to select exercises, schedules the sessions and saves session data to **Cloud Firestore**.

In an isolated check, a synthetic intermediate user with a beginner-only exercise catalogue received three nonempty sessions. Each session contained unique exercise IDs, and all three simulated writes carried the synthetic user's identity. This check exercised the planning logic with test data and simulated services. Device rendering and live database behaviour were outside its scope.

## Team credit

Hustle Muscle was a collaborative AUT software development project. My individual contribution described here covers workout planning. The wider app, including authentication, diet tracking and workout logging, reflects the team's combined work.

[Taha Bazyar's engineering profile](https://github.com/tahabazyar)
