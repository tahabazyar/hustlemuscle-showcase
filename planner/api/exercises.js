// The exercise catalogue the planner chooses from (public-domain free-exercise-db).
const CATALOGUE_URL =
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';

export const getAllExercises = async () => (await fetch(CATALOGUE_URL)).json();
