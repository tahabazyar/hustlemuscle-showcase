import { getAuth } from 'firebase/auth';
import { getDocs, writeBatch } from 'firebase/firestore';
import { getAllExercises } from '../api/exercises';
import { getUserDetailsFromUserDetailsCollection } from '../database/UserDB';
import { generateWorkoutPlan, selectWorkoutPlan } from '../utils/planGenerator';
import { saveReplacedExercise } from '../utils/planStorage';

jest.mock('firebase/auth', () => ({ getAuth: jest.fn() }));
jest.mock('../database/firebase', () => ({ db: {} }));
jest.mock('../api/exercises', () => ({ getAllExercises: jest.fn() }));
jest.mock('../database/UserDB', () => ({ getUserDetailsFromUserDetailsCollection: jest.fn() }));
jest.mock('firebase/firestore', () => ({
  collection: (_, ...path) => path.join('/'),
  doc: (...parts) => parts.filter(part => typeof part === 'string').join('/'),
  where: (field, operator, value) => ({ field, value }),
  query: (name, ...filters) => ({ name, filters }),
  getDocs: jest.fn(),
  writeBatch: jest.fn(),
}));

const input = { goal: 'strength', level: 'intermediate', equipment: ['band'], daysPerWeek: 3 };
const start = new Date(2026, 0, 4, 12); // Sunday, in the user's local time.
const userId = 'synthetic-owner';
function exercise(id, muscle, extra = {}) {
  return { id, name: id, primaryMuscles: [muscle], secondaryMuscles: [],
    category: 'strength', level: 'beginner', equipment: 'none', ...extra };
}

const catalogue = [
  exercise('press', 'chest', { secondaryMuscles: ['triceps'] }),
  exercise('row', 'lats', { equipment: 'Band' }),
  exercise('squat', 'quadriceps'),
  exercise('press', 'chest'),
  exercise('advanced', 'chest', { level: 'expert' }),
  exercise('machine', 'chest', { equipment: 'cable' }),
  exercise('cardio', 'chest', { category: 'cardio' }),
];

let documents;
let rejectCommit;
beforeEach(() => {
  jest.clearAllMocks();
  documents = new Map();
  rejectCommit = false;
  getAuth.mockReturnValue({ currentUser: { uid: userId } });
  getAllExercises.mockResolvedValue(catalogue);
  getUserDetailsFromUserDetailsCollection.mockResolvedValue(input);
  getDocs.mockImplementation(async ({ name, filters }) => ({
    docs: [...documents].filter(([ref, record]) => ref.startsWith(name + '/') &&
      filters.every(({ field, value }) => record[field] === value))
      .map(([ref, data]) => ({ ref, data: () => data })),
  }));
  writeBatch.mockImplementation(() => {
    const writes = [];
    return {
      set: (ref, data) => writes.push([ref, data]),
      update: (ref, data) => writes.push([ref, data]),
      commit: async () => {
        if (rejectCommit) throw new Error('Synthetic commit failure');
        for (const [ref, data] of writes) documents.set(ref, { ...documents.get(ref), ...data });
      },
    };
  });
});

test.each([
  [3, ['Monday', 'Wednesday', 'Friday']],
  [4, ['Monday', 'Tuesday', 'Thursday', 'Friday']],
  [5, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']],
])('selects the %i-day split using the available equipment and level', (daysPerWeek, weekdays) => {
  const result = selectWorkoutPlan({ ...input, daysPerWeek }, catalogue);
  expect(result.plan.map(day => day.dayOfWeek)).toEqual(weekdays);
  expect(result.durationWeeks).toBe(12);
  expect(result.warnings.length).toBeGreaterThan(0);
  const selected = new Set();
  for (const day of result.plan) {
    const ids = day.exercises.map(ex => ex.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(6);
    ids.forEach(id => selected.add(id));
  }
  expect([...selected].sort()).toEqual(['press', 'row', 'squat']);
});

test('prefers primary and experience matches, caps full days, and retains the goal prescription', () => {
  const exercises = ['chest', 'shoulders', 'triceps'].flatMap(muscle => [
    exercise(muscle + '-first', muscle, { level: 'intermediate' }),
    exercise(muscle + '-second', muscle, { level: 'intermediate' }),
    exercise(muscle + '-fallback', muscle),
    exercise(muscle + '-secondary', 'other', { level: 'intermediate', secondaryMuscles: [muscle] }),
  ]);
  const day = selectWorkoutPlan(input, exercises).plan[0];
  expect(day.exercises).toHaveLength(6);
  for (const ex of day.exercises) {
    expect(ex.id).toMatch(/-(first|second)$/);
    expect(ex).toMatchObject({ sets: 4, reps: '4 - 6', restTime: '2-3 min' });
  }
});

test('rejects invalid preferences and reports an empty catalogue', () => {
  expect(() => selectWorkoutPlan({ ...input, daysPerWeek: 2 }, catalogue)).toThrow('Unsupported');
  expect(() => selectWorkoutPlan(input, [])).toThrow('No exercises');
});

test('requires a signed-in owner before reading preferences or writing', async () => {
  getAuth.mockReturnValue({ currentUser: null });
  await expect(generateWorkoutPlan(start)).rejects.toThrow('not authenticated');
  expect(getUserDetailsFromUserDetailsCollection).not.toHaveBeenCalled();
  expect(writeBatch).not.toHaveBeenCalled();
});

test('concurrent first generation and retry preserve one plan and its matching sessions', async () => {
  await Promise.all([generateWorkoutPlan(start), generateWorkoutPlan(start)]);
  expect(documents.size).toBe(4);
  const previous = [...documents];
  rejectCommit = true;
  await expect(generateWorkoutPlan(new Date(2026, 1, 1))).rejects.toThrow('Synthetic commit failure');
  expect([...documents]).toEqual(previous);
  rejectCommit = false;
  const updated = await generateWorkoutPlan(new Date(2026, 1, 1));
  expect(getUserDetailsFromUserDetailsCollection).toHaveBeenCalledWith(userId);
  expect(documents.size).toBe(4);
  const records = [...documents.values()];
  expect(records.find(item => item.userId === userId).plan).toEqual(updated.plan);
  for (const day of updated.plan) {
    const session = records.find(item => item.session_id === day.session_id);
    expect(session.user_id).toBe(userId);
    expect(session.exercise_id).toEqual(day.exercises.map(ex => ex.id));
    expect(session.dates).toHaveLength(12);
    expect(new Date(session.dates[0]).getMonth()).toBe(1);
  }
  expect(new Date(records.find(item => item.day_of_week === 'Monday').dates[0]).getDate()).toBe(2);
});

test('reuses legacy document references and leaves another owner’s session untouched', async () => {
  const other = { user_id: 'synthetic-other', session_id: '1push', exercise_id: ['old'] };
  documents.set('workout_sessions/other', other);
  documents.set('workout_sessions/legacy', { user_id: userId, session_id: '1push' });
  documents.set('workoutPlans/legacy', { userId, userInputKey: 'strength-intermediate-3-band', createdAt: start });
  await generateWorkoutPlan(start);
  expect(documents.size).toBe(5);
  expect(documents.get('workout_sessions/legacy').exercise_id).toEqual(['press']);
  expect(documents.get('workoutPlans/legacy').createdAt).toEqual(start);
  expect(documents.get('workout_sessions/other')).toEqual(other);
});

test('replacing an exercise updates upcoming dates and leaves completed ones as they were', async () => {
  const { plan } = await generateWorkoutPlan(start);
  const day = plan[0];
  const timeline = `workoutTimeline/${userId}/datedExercises`;
  const logged = { programId: day.session_id, exercises: [{ exerciseId: 'press', exerciseName: 'press', weight: 40 }] };
  documents.set(`${timeline}/done`, { ...logged, completionStatus: 'complete' });
  documents.set(`${timeline}/next`, { ...logged, completionStatus: 'incomplete' });

  const replacement = { id: 'dip', name: 'dip', instructions: ['Lower slowly.'] };
  const updatedDay = { ...day, exercises: [replacement] };
  await saveReplacedExercise(userId, input, [updatedDay, ...plan.slice(1)], updatedDay, 'press', replacement);

  expect(documents.get(`${timeline}/next`).exercises[0]).toMatchObject({ exerciseId: 'dip', exerciseName: 'dip', weight: 40 });
  expect(documents.get(`${timeline}/done`).exercises[0].exerciseId).toBe('press');
  const session = [...documents.values()].find(item => item.session_id === day.session_id && item.user_id);
  expect(session.exercise_id).toEqual(['dip']);
});
