// Firestore reads and writes for generated plans. A plan lives in three places,
// which have to agree with each other:
//   workoutPlans       the plan as shown on the plan screen
//   workout_sessions   one record per training day of the split
//   workoutTimeline    one record per calendar date, used by the workout log
import { collection, doc, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { db } from '../database/firebase';

// Keep the original key so existing preference-specific plans remain accessible.
export function createUserInputKey({ goal, level, daysPerWeek, equipment }) {
  return `${goal}-${level}-${daysPerWeek}-${[...equipment].sort().join(',')}`;
}

export async function findPlan(userId, userInput) {
  const snapshot = await getDocs(query(collection(db, 'workoutPlans'),
    where('userId', '==', userId), where('userInputKey', '==', createUserInputKey(userInput))));
  return snapshot.docs[0];
}

function documentId(owner, key) {
  return encodeURIComponent(JSON.stringify([owner, key]));
}

// Writes the plan and its sessions in one batch, so a failure leaves the
// previous plan intact. Regenerating reuses the existing documents.
export async function saveGeneratedPlan(userId, userInput, generated, datesByDay, startDate) {
  const userInputKey = createUserInputKey(userInput);
  const sessions = collection(db, 'workout_sessions');
  const [existingPlan, existingSessions] = await Promise.all([
    findPlan(userId, userInput),
    getDocs(query(sessions, where('user_id', '==', userId))),
  ]);
  const refs = new Map();
  for (const snapshot of existingSessions.docs) {
    const id = snapshot.data().session_id;
    if (!refs.has(id)) refs.set(id, snapshot.ref);
  }
  const batch = writeBatch(db);
  const planRef = existingPlan?.ref ?? doc(db, 'workoutPlans', documentId(userId, userInputKey));
  const now = new Date();
  batch.set(planRef, {
    userId, userInput, userInputKey, ...generated,
    createdAt: existingPlan?.data().createdAt ?? startDate,
    updatedAt: now,
  }, { merge: true });

  for (const day of generated.plan) {
    const id = day.session_id;
    const ref = refs.get(id) ?? doc(sessions, documentId(userId, id));
    batch.set(ref, {
      user_id: userId,
      session_id: id,
      session_name: day.day.slice(4).replace('_', ' ').toLowerCase(),
      exercise_id: day.exercises.map(exercise => exercise.id),
      exercise_name: day.exercises.map(exercise => exercise.name),
      workout_plan_id: `plan_${userId}`,
      day_of_week: day.dayOfWeek,
      dates: datesByDay[day.dayOfWeek],
      createdAt: now.toISOString(),
    }, { merge: true });
  }
  await batch.commit();
}

// Swaps one exercise for another everywhere the plan is stored: the plan, that
// day's session, and every upcoming (not yet completed) date on the timeline.
export async function saveReplacedExercise(userId, userInput, plan, day, oldId, replacement) {
  const [planDoc, sessions, timeline] = await Promise.all([
    findPlan(userId, userInput),
    getDocs(query(collection(db, 'workout_sessions'),
      where('user_id', '==', userId), where('session_id', '==', day.session_id))),
    getDocs(query(collection(db, 'workoutTimeline', userId, 'datedExercises'),
      where('programId', '==', day.session_id))),
  ]);
  const batch = writeBatch(db);
  const updatedAt = new Date();

  if (planDoc) batch.update(planDoc.ref, { plan, updatedAt });
  for (const session of sessions.docs) {
    batch.update(session.ref, {
      exercise_id: day.exercises.map(exercise => exercise.id),
      exercise_name: day.exercises.map(exercise => exercise.name),
      updatedAt,
    });
  }
  for (const dated of timeline.docs) {
    const data = dated.data();
    if (data.completionStatus === 'complete') continue; // keep training history as it happened
    batch.update(dated.ref, {
      exercises: data.exercises.map(entry => entry.exerciseId === oldId
        ? { ...entry, exerciseId: replacement.id, exerciseName: replacement.name,
            instructions: replacement.instructions }
        : entry),
    });
  }
  await batch.commit();
}
