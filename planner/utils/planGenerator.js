// Workout planner: turns a user's training preferences into a weekly programme.
//
//   generateWorkoutPlan  reads the signed-in user's preferences, builds the plan,
//                        dates every session and saves it.
//   selectWorkoutPlan    the exercise selection itself. It has no Firebase or
//                        network access, so it can be tested on its own.
import { getAllExercises } from '../api/exercises';
import { saveGeneratedPlan } from './planStorage';
import { getUserDetailsFromUserDetailsCollection } from '../database/UserDB';
import { getAuth } from 'firebase/auth';

// Which catalogue categories serve each fitness goal.
const GOAL_CATEGORIES = {
  'weight loss': ['cardio', 'plyometrics'],
  'muscle gain': ['strength', 'powerlifting', 'strongman'],
  'flexibility': ['stretching'],
  'endurance': ['cardio', 'plyometrics'],
  'strength': ['strength', 'olympic weightlifting', 'powerlifting'],
};

// Sets, repetitions and rest prescribed for each goal.
const GOAL_PARAMETERS = {
  'muscle gain': { sets: 3, reps: '8 - 12', rest: '60-90s' },
  'strength': { sets: 4, reps: '4 - 6', rest: '2-3 min' },
  'weight loss': { sets: 3, reps: '12 - 15', rest: '30-60s' },
  'flexibility': { sets: 'N/A', reps: '10-20s hold', rest: 'N/A' },
  'endurance': { sets: 3, reps: '15 - 20', rest: '30s' },
};

// Programme length in weeks, by goal and experience.
const DURATION_WEEKS = {
  'muscle gain': { beginner: 8, intermediate: 12, expert: 16 },
  'weight loss': { beginner: 4, intermediate: 8, expert: 12 },
  'strength': { beginner: 8, intermediate: 12, expert: 16 },
  'flexibility': { beginner: 4, intermediate: 6, expert: 8 },
  'endurance': { beginner: 4, intermediate: 8, expert: 12 },
};
const DEFAULT_DURATION_WEEKS = 4;

// Exercise levels a user may be given, most preferred first. Experienced users
// can fall back to easier exercises, but never the other way round.
const LEVEL_PRIORITY = {
  beginner: ['beginner'],
  intermediate: ['intermediate', 'beginner'],
  expert: ['expert', 'intermediate', 'beginner'],
};

// Training split for each supported number of days: the muscles worked each day.
const SPLITS = {
  3: {
    Day_1_push: ['chest', 'shoulders', 'triceps'],
    Day_2_pull: ['lats', 'lower back', 'middle back', 'traps', 'biceps'],
    Day_3_legs: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
  },
  4: {
    Day_1_upper: ['chest', 'lats', 'lower back', 'middle back', 'traps', 'shoulders', 'biceps', 'triceps'],
    Day_2_lower: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
    Day_3_push: ['chest', 'shoulders', 'triceps'],
    Day_4_pull: ['lats', 'lower back', 'middle back', 'traps', 'biceps'],
  },
  5: {
    Day_1_chest_triceps: ['chest', 'triceps'],
    Day_2_back_biceps: ['lats', 'lower back', 'middle back', 'traps', 'biceps'],
    Day_3_legs: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
    Day_4_shoulders: ['shoulders'],
    Day_5_core: ['abdominals', 'obliques'],
  },
};

// Weekdays the sessions fall on, leaving rest days where the week allows.
const TRAINING_WEEKDAYS = {
  3: ['Monday', 'Wednesday', 'Friday'],
  4: ['Monday', 'Tuesday', 'Thursday', 'Friday'],
  5: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
};

const MAX_EXERCISES_PER_DAY = 6;

// The dates of one weekday's sessions, one per week, starting on or after startDate.
const getWeeklyDates = (startDate, weekday, numberOfWeeks) => {
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const first = new Date(startDate);
  first.setHours(0, 0, 0, 0);
  first.setDate(first.getDate() + ((weekdays.indexOf(weekday) - first.getDay() + 7) % 7));

  return Array.from({ length: numberOfWeeks }, (_, week) => {
    const date = new Date(first);
    date.setDate(first.getDate() + week * 7);
    return date;
  });
};

// e.g. "3 Month Strength Program"
const generatePlanName = (goal, durationWeeks) => {
  const months = Math.round(durationWeeks / 4);
  return `${months} Month ${goal.charAt(0).toUpperCase()}${goal.slice(1)} Program`;
};

// Builds, dates and saves a plan for the signed-in user.
export const generateWorkoutPlan = async (startDate = new Date()) => {
  const auth = getAuth();
  const userId = auth.currentUser?.uid;
  if (!userId) {
    throw new Error('User not authenticated.');
  }

  if (isNaN(new Date(startDate).getTime())) {
    startDate = new Date();
  }

  const userInput = await getUserDetailsFromUserDetailsCollection(userId);
  if (!userInput) {
    throw new Error('User preferences not found in Firestore.');
  }
  const { goal, level, daysPerWeek, equipment } = userInput;

  const generated = selectWorkoutPlan(userInput, await getAllExercises());
  const datesByDay = {};
  for (const day of generated.plan) {
    datesByDay[day.dayOfWeek] = getWeeklyDates(startDate, day.dayOfWeek, generated.durationWeeks)
      .map(date => date.toISOString());
  }

  // The requests above take a while; never save under an account that has since signed out.
  if (getAuth().currentUser?.uid !== userId) throw new Error('Signed-in user changed.');
  await saveGeneratedPlan(userId, { goal, level, daysPerWeek, equipment }, generated, datesByDay, startDate);
  return { ...generated, userId };
};

// The catalogue exercises this user can actually do: suited to their goal, no
// harder than their level, and using equipment they own (or none at all).
export function filterExercises({ goal, level, equipment }, allExercises) {
  const categories = GOAL_CATEGORIES[goal.toLowerCase()] || [];
  const levels = LEVEL_PRIORITY[level.toLowerCase()] || [];
  const owned = new Set(['body only', 'none', ...equipment.map(item => item.toLowerCase())]);

  return allExercises.filter(exercise =>
    levels.includes(exercise.level?.toLowerCase()) &&
    owned.has(exercise.equipment?.toLowerCase()) &&
    categories.includes(exercise.category?.toLowerCase())
  );
}

// Fisher-Yates shuffle of a copy, so regenerating a plan gives some variety.
function shuffled(exercises) {
  const result = [...exercises];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Picks one day's exercises, sharing the slots between its muscles. For each
// muscle, exercises that train it directly are preferred over ones that only
// train it secondarily, and within each group the user's own level comes first.
function selectExercisesForDay(muscles, exercises, levels) {
  const byExperience = list => shuffled(list).sort((a, b) =>
    levels.indexOf(a.level.toLowerCase()) - levels.indexOf(b.level.toLowerCase())
  );
  const perMuscle = Math.ceil(MAX_EXERCISES_PER_DAY / muscles.length);
  const selected = [];
  const usedIds = new Set(); // one movement can match several muscles

  for (const muscle of muscles) {
    const primary = exercises.filter(ex => ex.primaryMuscles?.includes(muscle));
    const secondary = exercises.filter(ex =>
      !ex.primaryMuscles?.includes(muscle) && ex.secondaryMuscles?.includes(muscle)
    );
    let taken = 0;
    for (const exercise of [...byExperience(primary), ...byExperience(secondary)]) {
      if (taken === perMuscle) break;
      if (usedIds.has(exercise.id)) continue;
      selected.push(exercise);
      usedIds.add(exercise.id);
      taken++;
    }
  }

  // Days with many muscle groups can collect more than the limit.
  return shuffled(selected).slice(0, MAX_EXERCISES_PER_DAY);
}

export function selectWorkoutPlan(userInput, allExercises) {
  const { goal, level, daysPerWeek, equipment } = userInput;
  const split = SPLITS[daysPerWeek];
  if (!split) {
    throw new Error(`Unsupported training days: ${daysPerWeek}`);
  }

  const available = filterExercises(userInput, allExercises);
  if (available.length === 0) {
    throw new Error('No exercises found matching your filters. Try different equipment or goal.');
  }
  console.log(`Filtered ${available.length} exercises for goal "${goal}", level "${level}", and equipment: ${equipment.join(', ')}`);

  const levels = LEVEL_PRIORITY[level.toLowerCase()] || [];
  const { sets, reps, rest } = GOAL_PARAMETERS[goal.toLowerCase()] || {};
  const durationWeeks =
    DURATION_WEEKS[goal.toLowerCase()]?.[level.toLowerCase()] || DEFAULT_DURATION_WEEKS;
  const warnings = [];

  const plan = Object.entries(split).map(([dayKey, muscles], index) => {
    const dayName = dayKey.replace(/_/g, ' '); // "Day_1_push" -> "Day 1 push"
    const exercises = selectExercisesForDay(muscles, available, levels);

    if (exercises.length === 0) {
      warnings.push(`⚠️ No exercises found for ${dayName}. Try adding more equipment or changing your fitness goal.`);
    } else if (exercises.length < 3) {
      warnings.push(`⚠️ Very few exercises for ${dayName}. Consider adjusting equipment, fitness level, or training days.`);
    }

    return {
      day: dayName.toUpperCase(),
      session_id: dayKey.toLowerCase().replace('day_', '').replace('_', ''),
      muscleFocus: muscles.join(' & '),
      dayOfWeek: TRAINING_WEEKDAYS[daysPerWeek][index],
      exercises: exercises.map(ex => ({
        id: ex.id,
        name: ex.name,
        sets,
        reps,
        restTime: rest,
        instructions: ex.instructions || 'Follow correct form.',
        muscles: ex.primaryMuscles || ['muscles not defined'],
      })),
    };
  });

  const totalExercises = plan.reduce((sum, day) => sum + day.exercises.length, 0);
  if (totalExercises < daysPerWeek * 3) {
    warnings.push(`⚠️ Your plan has only ${totalExercises} exercises in total. Try increasing your equipment, training days, or selecting a higher fitness level.`);
  }
  return { plan, warnings, durationWeeks, planName: generatePlanName(goal, durationWeeks) };
}
