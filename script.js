/* =========================================================================
   AI FITNESS COACH — frontend prototype
   Pure HTML/CSS/JS. No backend. No real AI calls.
   Everything is persisted in the browser via localStorage.
   ========================================================================= */

/* ---------------------------------------------------------------------
   0. SMALL DOM HELPERS
   --------------------------------------------------------------------- */
const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

function todayStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10); // "YYYY-MM-DD"
}

/* ---------------------------------------------------------------------
   1. LOCAL STORAGE "DATABASE" LAYER
   ---------------------------------------------------------------------
   afc_users        -> array of { name, email, password }
   afc_session      -> email of the logged-in user (or null)
   afc_data_<email> -> { profile, habits, streak, progressLog, chat }
   ------------------------------------------------------------------- */
const USERS_KEY   = 'afc_users';
const SESSION_KEY = 'afc_session';
const SESSION_ROLE_KEY = 'afc_session_role';

function loadUsers() {
  return JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
}
function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

// make sure a demo admin account always exists
function seedAdmin() {
  const users = loadUsers();
  if (!users.some(u => u.role === 'admin')) {
    users.push({
      name: 'Admin',
      email: 'admin@fitcoach.com',
      password: 'admin123',
      role: 'admin',
      banned: false
    });
    saveUsers(users);
  }
}
seedAdmin();

/* ---- admin action log ---- */
const ADMIN_LOG_KEY = 'afc_admin_logs';
function loadAdminLogs() {
  return JSON.parse(localStorage.getItem(ADMIN_LOG_KEY) || '[]');
}
function logAdminAction(action, detail) {
  const logs = loadAdminLogs();
  logs.unshift({ time: new Date().toLocaleString(), action, detail });
  localStorage.setItem(ADMIN_LOG_KEY, JSON.stringify(logs.slice(0, 200)));
}

function dataKey(email) { return `afc_data_${email}`; }

function defaultUserData() {
  return {
    profile: null,          // { age, gender, height, weight, activity, allergy, goal, adminNote? }
    habits: {},              // { "2026-08-09": { water, meals:{}, workout, sleep } }
    streak: { count: 0, lastDate: null },
    progressLog: [],         // [{ date, weight }]
    chat: [],                 // [{ from: 'user'|'bot', text }]
    lastLogin: null,
    lastWorkoutPlan: null,    // { goal, location, generatedAt, flagged }
    lastDietPlan: null        // { targetCalories, meals, generatedAt, flagged }
  };
}

function loadUserData(email) {
  const raw = localStorage.getItem(dataKey(email));
  return raw ? JSON.parse(raw) : defaultUserData();
}
function saveUserData(email, data) {
  localStorage.setItem(dataKey(email), JSON.stringify(data));
}

let currentEmail = localStorage.getItem(SESSION_KEY) || null;
let currentData  = currentEmail ? loadUserData(currentEmail) : null;

function persist() {
  if (currentEmail) saveUserData(currentEmail, currentData);
}

/* ---------------------------------------------------------------------
   2. AUTH
   --------------------------------------------------------------------- */
function switchAuthTab(target) {
  $$('.auth-tab').forEach(t => t.classList.toggle('active', t.dataset.auth === target));
  $('#form-login').classList.toggle('active', target === 'login');
  $('#form-register').classList.toggle('active', target === 'register');
}
$$('.auth-tab').forEach(tab => tab.addEventListener('click', () => switchAuthTab(tab.dataset.auth)));

$('#form-register').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#reg-name').value.trim();
  const email = $('#reg-email').value.trim().toLowerCase();
  const password = $('#reg-password').value;
  const errorEl = $('#reg-error');

  if (password.length < 6) {
    errorEl.textContent = 'Password must be at least 6 characters.';
    return;
  }
  const users = loadUsers();
  if (users.some(u => u.email === email)) {
    errorEl.textContent = 'An account with this email already exists.';
    return;
  }
  users.push({ name, email, password, role: 'user', banned: false });
  saveUsers(users);
  saveUserData(email, defaultUserData());
  errorEl.textContent = '';
  logIn(email);
});

$('#form-login').addEventListener('submit', e => {
  e.preventDefault();
  const email = $('#login-email').value.trim().toLowerCase();
  const password = $('#login-password').value;
  const errorEl = $('#login-error');

  const users = loadUsers();
  const user = users.find(u => u.email === email && u.password === password);
  if (!user) {
    errorEl.textContent = 'Incorrect email or password.';
    return;
  }
  if (user.banned) {
    errorEl.textContent = 'This account has been suspended. Contact support.';
    return;
  }
  errorEl.textContent = '';

  if (user.role === 'admin') {
    logInAdmin();
  } else {
    logIn(email);
  }
});

function logIn(email) {
  currentEmail = email;
  currentData = loadUserData(email);
  currentData.lastLogin = new Date().toISOString();
  localStorage.setItem(SESSION_KEY, email);
  localStorage.setItem(SESSION_ROLE_KEY, 'user');
  persist();
  enterApp();
}

function logInAdmin() {
  localStorage.setItem(SESSION_KEY, 'admin@fitcoach.com');
  localStorage.setItem(SESSION_ROLE_KEY, 'admin');
  $('#view-auth').classList.remove('active');
  $('#view-auth').classList.add('hidden');
  $('#admin-shell').classList.remove('hidden');
  renderAdminUsers();
}

$('#btn-logout').addEventListener('click', () => {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_ROLE_KEY);
  currentEmail = null;
  currentData = null;
  $('#app-shell').classList.add('hidden');
  $('#view-auth').classList.remove('hidden');
  $('#view-auth').classList.add('active');
  $('#form-login').reset();
  $('#form-register').reset();
});

$('#btn-admin-logout').addEventListener('click', () => {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_ROLE_KEY);
  $('#admin-shell').classList.add('hidden');
  $('#view-auth').classList.remove('hidden');
  $('#view-auth').classList.add('active');
  $('#form-login').reset();
});

function enterApp() {
  $('#view-auth').classList.remove('active');
  $('#view-auth').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');

  const users = loadUsers();
  const user = users.find(u => u.email === currentEmail);
  $('#sidenav-username').textContent = user ? user.name : currentEmail;
  $('#dash-name').textContent = user ? user.name.split(' ')[0] : 'Athlete';

  if (currentData.profile) fillOnboardingForm(currentData.profile);
  renderDashboard();
  renderHabitsView();
  renderProgressView();
  renderChat();
}

/* ---------------------------------------------------------------------
   3. NAVIGATION
   --------------------------------------------------------------------- */
function goToView(viewName) {
  $$('.nav-item[data-view]').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.view === viewName)
  );
  $$('#app-shell .view').forEach(sec =>
    sec.classList.toggle('active', sec.id === `view-${viewName}`)
  );
  if (viewName === 'dashboard') renderDashboard();
  if (viewName === 'habits') renderHabitsView();
  if (viewName === 'progress') renderProgressView();
}

$$('.nav-item[data-view]').forEach(btn =>
  btn.addEventListener('click', () => goToView(btn.dataset.view))
);
$$('[data-goto]').forEach(btn =>
  btn.addEventListener('click', () => goToView(btn.dataset.goto))
);

function goToAdminView(viewName) {
  $$('#admin-sidenav .nav-item[data-aview]').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.aview === viewName)
  );
  $$('#admin-shell .view').forEach(sec =>
    sec.classList.toggle('active', sec.id === `view-admin-${viewName}`)
  );
  if (viewName === 'users') renderAdminUsers();
  if (viewName === 'analytics') renderAdminAnalytics();
  if (viewName === 'ai') renderAdminAI();
  if (viewName === 'plans') renderAdminPlans();
  if (viewName === 'chat') renderAdminChat();
  if (viewName === 'logs') renderAdminLogs();
}
$$('#admin-sidenav .nav-item[data-aview]').forEach(btn =>
  btn.addEventListener('click', () => goToAdminView(btn.dataset.aview))
);

/* ---------------------------------------------------------------------
   4. ONBOARDING — GOAL & BODY PROFILE
   --------------------------------------------------------------------- */
let selectedGoal = null;

$$('.goal-option').forEach(btn => {
  btn.addEventListener('click', () => {
    selectedGoal = btn.dataset.goal;
    $$('.goal-option').forEach(b => b.classList.toggle('selected', b === btn));
  });
});

function fillOnboardingForm(profile) {
  $('#ob-age').value = profile.age;
  $('#ob-gender').value = profile.gender;
  $('#ob-height').value = profile.height;
  $('#ob-weight').value = profile.weight;
  $('#ob-activity').value = profile.activity;
  $('#ob-allergy').value = profile.allergy;
  selectedGoal = profile.goal;
  $$('.goal-option').forEach(b => b.classList.toggle('selected', b.dataset.goal === profile.goal));
}

$('#form-onboarding').addEventListener('submit', e => {
  e.preventDefault();
  const successEl = $('#ob-success');

  if (!selectedGoal) {
    successEl.style.color = 'var(--hot)';
    successEl.textContent = 'Please choose a goal before saving.';
    return;
  }

  currentData.profile = {
    age: Number($('#ob-age').value),
    gender: $('#ob-gender').value,
    height: Number($('#ob-height').value),
    weight: Number($('#ob-weight').value),
    activity: Number($('#ob-activity').value),
    allergy: $('#ob-allergy').value,
    goal: selectedGoal
  };
  persist();

  successEl.style.color = 'var(--cool)';
  successEl.textContent = 'Profile saved. Head to Calculators or Workout Plan next.';
  renderDashboard();
});

/* ---------------------------------------------------------------------
   5. CALCULATORS — BMI & TDEE (CALORIES)
   --------------------------------------------------------------------- */
function computeBMI(heightCm, weightKg) {
  const h = heightCm / 100;
  return weightKg / (h * h);
}
function bmiTag(bmi) {
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy range';
  if (bmi < 30) return 'Overweight';
  return 'Obese range';
}

$('#btn-calc-bmi').addEventListener('click', () => {
  const h = Number($('#bmi-height').value);
  const w = Number($('#bmi-weight').value);
  if (!h || !w) return;
  const bmi = computeBMI(h, w);
  $('#bmi-result').textContent = bmi.toFixed(1);
  $('#bmi-tag').textContent = bmiTag(bmi);
});

// Mifflin-St Jeor equation for BMR, scaled by activity multiplier
function computeTDEE(profile) {
  const { age, gender, height, weight, activity } = profile;
  let bmr = 10 * weight + 6.25 * height - 5 * age;
  bmr += gender === 'male' ? 5 : gender === 'female' ? -161 : -78;
  return bmr * activity;
}
function goalCalories(tdee, goal) {
  switch (goal) {
    case 'loss': return Math.round(tdee - 500);
    case 'gain': return Math.round(tdee + 400);
    case 'muscle': return Math.round(tdee + 250);
    default: return Math.round(tdee);
  }
}

$('#btn-calc-calories').addEventListener('click', () => {
  if (!currentData.profile) {
    alert('Save your Goal & Body profile first.');
    return;
  }
  const tdee = computeTDEE(currentData.profile);
  const target = goalCalories(tdee, currentData.profile.goal);
  $('#cal-maintenance').textContent = Math.round(tdee);
  $('#cal-target').textContent = target;
});

/* ---------------------------------------------------------------------
   6. WORKOUT PLAN GENERATOR
   --------------------------------------------------------------------- */
const WORKOUT_PLANS = {
  loss: {
    home: [
      { day: 'Mon', focus: 'Full Body Circuit', exercises: [
        { name: 'Bodyweight squats', sets: 4, reps: '20' },
        { name: 'Push-ups', sets: 4, reps: '12-15' },
        { name: 'Mountain climbers', sets: 3, reps: '30s' },
        { name: 'Plank', sets: 3, reps: '45s' } ] },
      { day: 'Tue', focus: 'Cardio / HIIT', exercises: [
        { name: 'Jumping jacks', sets: 4, reps: '40s on/20s off' },
        { name: 'High knees', sets: 4, reps: '30s' },
        { name: 'Burpees', sets: 3, reps: '10' } ] },
      { day: 'Wed', focus: 'Rest / Active Recovery', exercises: [
        { name: 'Brisk walk', sets: 1, reps: '30 min' } ] },
      { day: 'Thu', focus: 'Lower Body', exercises: [
        { name: 'Lunges', sets: 4, reps: '12/leg' },
        { name: 'Glute bridge', sets: 4, reps: '15' },
        { name: 'Calf raises', sets: 3, reps: '20' } ] },
      { day: 'Fri', focus: 'Upper Body + Core', exercises: [
        { name: 'Incline push-ups', sets: 4, reps: '12' },
        { name: 'Tricep dips (chair)', sets: 3, reps: '12' },
        { name: 'Bicycle crunches', sets: 3, reps: '20' } ] },
      { day: 'Sat', focus: 'Cardio / HIIT', exercises: [
        { name: 'Jump rope (or imaginary)', sets: 5, reps: '1 min' },
        { name: 'Squat jumps', sets: 3, reps: '15' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Stretch / mobility', sets: 1, reps: '15 min' } ] }
    ],
    gym: [
      { day: 'Mon', focus: 'Full Body + Cardio', exercises: [
        { name: 'Leg press', sets: 4, reps: '15' },
        { name: 'Lat pulldown', sets: 4, reps: '12' },
        { name: 'Treadmill incline walk', sets: 1, reps: '20 min' } ] },
      { day: 'Tue', focus: 'HIIT Machines', exercises: [
        { name: 'Rowing machine intervals', sets: 6, reps: '1 min hard / 1 min easy' },
        { name: 'Battle ropes', sets: 4, reps: '30s' } ] },
      { day: 'Wed', focus: 'Rest / Active Recovery', exercises: [
        { name: 'Light cycling', sets: 1, reps: '20 min' } ] },
      { day: 'Thu', focus: 'Lower Body', exercises: [
        { name: 'Goblet squats', sets: 4, reps: '15' },
        { name: 'Leg curl machine', sets: 4, reps: '12' },
        { name: 'Step-ups', sets: 3, reps: '12/leg' } ] },
      { day: 'Fri', focus: 'Upper Body + Core', exercises: [
        { name: 'Cable chest press', sets: 4, reps: '12' },
        { name: 'Seated row', sets: 4, reps: '12' },
        { name: 'Cable crunch', sets: 3, reps: '15' } ] },
      { day: 'Sat', focus: 'Cardio', exercises: [ { name: 'Elliptical steady state', sets: 1, reps: '30 min' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Stretch / foam roll', sets: 1, reps: '15 min' } ] }
    ]
  },
  gain: {
    home: [
      { day: 'Mon', focus: 'Push (Chest/Shoulders)', exercises: [
        { name: 'Push-ups (weighted backpack)', sets: 5, reps: '10-12' },
        { name: 'Pike push-ups', sets: 4, reps: '10' } ] },
      { day: 'Tue', focus: 'Pull (Back/Arms)', exercises: [
        { name: 'Towel rows (doorframe)', sets: 5, reps: '12' },
        { name: 'Chin-ups (if available)', sets: 4, reps: 'max' } ] },
      { day: 'Wed', focus: 'Legs', exercises: [
        { name: 'Bulgarian split squats', sets: 4, reps: '12/leg' },
        { name: 'Single-leg glute bridge', sets: 4, reps: '12/leg' } ] },
      { day: 'Thu', focus: 'Rest', exercises: [ { name: 'Light walk', sets: 1, reps: '20 min' } ] },
      { day: 'Fri', focus: 'Full Body Strength', exercises: [
        { name: 'Weighted squats (backpack)', sets: 5, reps: '10' },
        { name: 'Push-ups', sets: 5, reps: '12' } ] },
      { day: 'Sat', focus: 'Core + Mobility', exercises: [
        { name: 'Weighted plank', sets: 4, reps: '40s' },
        { name: 'Hip mobility flow', sets: 1, reps: '10 min' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Full rest day', sets: 1, reps: '-' } ] }
    ],
    gym: [
      { day: 'Mon', focus: 'Push (Chest/Shoulders/Triceps)', exercises: [
        { name: 'Bench press', sets: 5, reps: '8' },
        { name: 'Shoulder press', sets: 4, reps: '10' },
        { name: 'Tricep pushdown', sets: 3, reps: '12' } ] },
      { day: 'Tue', focus: 'Pull (Back/Biceps)', exercises: [
        { name: 'Deadlift', sets: 5, reps: '6' },
        { name: 'Lat pulldown', sets: 4, reps: '10' },
        { name: 'Barbell curl', sets: 3, reps: '12' } ] },
      { day: 'Wed', focus: 'Legs', exercises: [
        { name: 'Back squat', sets: 5, reps: '8' },
        { name: 'Leg press', sets: 4, reps: '12' },
        { name: 'Calf raises', sets: 4, reps: '15' } ] },
      { day: 'Thu', focus: 'Rest', exercises: [ { name: 'Light cardio', sets: 1, reps: '15 min' } ] },
      { day: 'Fri', focus: 'Push + Pull (Upper)', exercises: [
        { name: 'Incline dumbbell press', sets: 4, reps: '10' },
        { name: 'Seated cable row', sets: 4, reps: '10' } ] },
      { day: 'Sat', focus: 'Legs + Core', exercises: [
        { name: 'Romanian deadlift', sets: 4, reps: '10' },
        { name: 'Hanging leg raise', sets: 3, reps: '12' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Full rest day', sets: 1, reps: '-' } ] }
    ]
  },
  muscle: {
    home: [
      { day: 'Mon', focus: 'Push', exercises: [
        { name: 'Push-ups (slow tempo)', sets: 5, reps: '15' },
        { name: 'Diamond push-ups', sets: 4, reps: '10' } ] },
      { day: 'Tue', focus: 'Pull', exercises: [
        { name: 'Towel rows', sets: 5, reps: '15' },
        { name: 'Superman hold', sets: 4, reps: '30s' } ] },
      { day: 'Wed', focus: 'Legs', exercises: [
        { name: 'Jump squats', sets: 4, reps: '15' },
        { name: 'Walking lunges', sets: 4, reps: '20 steps' } ] },
      { day: 'Thu', focus: 'Core', exercises: [
        { name: 'Plank variations', sets: 4, reps: '40s' },
        { name: 'Leg raises', sets: 4, reps: '15' } ] },
      { day: 'Fri', focus: 'Push + Pull', exercises: [
        { name: 'Pike push-ups', sets: 4, reps: '12' },
        { name: 'Towel rows', sets: 4, reps: '15' } ] },
      { day: 'Sat', focus: 'Legs + Core', exercises: [
        { name: 'Bulgarian split squats', sets: 4, reps: '12/leg' },
        { name: 'Bicycle crunches', sets: 3, reps: '20' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Mobility work', sets: 1, reps: '15 min' } ] }
    ],
    gym: [
      { day: 'Mon', focus: 'Chest & Triceps', exercises: [
        { name: 'Flat bench press', sets: 4, reps: '10' },
        { name: 'Cable fly', sets: 3, reps: '12' },
        { name: 'Tricep dips', sets: 3, reps: '12' } ] },
      { day: 'Tue', focus: 'Back & Biceps', exercises: [
        { name: 'Pull-ups', sets: 4, reps: 'max' },
        { name: 'Seated row', sets: 4, reps: '10' },
        { name: 'Dumbbell curl', sets: 3, reps: '12' } ] },
      { day: 'Wed', focus: 'Legs', exercises: [
        { name: 'Back squat', sets: 4, reps: '10' },
        { name: 'Leg extension', sets: 3, reps: '15' },
        { name: 'Leg curl', sets: 3, reps: '15' } ] },
      { day: 'Thu', focus: 'Shoulders & Core', exercises: [
        { name: 'Overhead press', sets: 4, reps: '10' },
        { name: 'Lateral raise', sets: 3, reps: '15' },
        { name: 'Cable crunch', sets: 3, reps: '15' } ] },
      { day: 'Fri', focus: 'Full Body Hypertrophy', exercises: [
        { name: 'Incline press', sets: 3, reps: '12' },
        { name: 'Lat pulldown', sets: 3, reps: '12' },
        { name: 'Leg press', sets: 3, reps: '12' } ] },
      { day: 'Sat', focus: 'Arms + Core', exercises: [
        { name: 'Superset curls/pushdowns', sets: 4, reps: '12' },
        { name: 'Hanging leg raise', sets: 3, reps: '12' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Full rest day', sets: 1, reps: '-' } ] }
    ]
  },
  maintain: {
    home: [
      { day: 'Mon', focus: 'Full Body', exercises: [
        { name: 'Squats', sets: 3, reps: '15' },
        { name: 'Push-ups', sets: 3, reps: '12' } ] },
      { day: 'Tue', focus: 'Cardio', exercises: [ { name: 'Brisk walk / jog', sets: 1, reps: '25 min' } ] },
      { day: 'Wed', focus: 'Rest', exercises: [ { name: 'Stretch', sets: 1, reps: '10 min' } ] },
      { day: 'Thu', focus: 'Full Body', exercises: [
        { name: 'Lunges', sets: 3, reps: '12/leg' },
        { name: 'Plank', sets: 3, reps: '30s' } ] },
      { day: 'Fri', focus: 'Cardio', exercises: [ { name: 'Cycling / jog', sets: 1, reps: '25 min' } ] },
      { day: 'Sat', focus: 'Light Full Body', exercises: [
        { name: 'Bodyweight circuit', sets: 3, reps: '10 each move' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Full rest day', sets: 1, reps: '-' } ] }
    ],
    gym: [
      { day: 'Mon', focus: 'Full Body', exercises: [
        { name: 'Squats', sets: 3, reps: '12' },
        { name: 'Bench press', sets: 3, reps: '12' } ] },
      { day: 'Tue', focus: 'Cardio', exercises: [ { name: 'Treadmill / bike', sets: 1, reps: '25 min' } ] },
      { day: 'Wed', focus: 'Rest', exercises: [ { name: 'Stretch / foam roll', sets: 1, reps: '10 min' } ] },
      { day: 'Thu', focus: 'Full Body', exercises: [
        { name: 'Lat pulldown', sets: 3, reps: '12' },
        { name: 'Leg press', sets: 3, reps: '12' } ] },
      { day: 'Fri', focus: 'Cardio', exercises: [ { name: 'Rowing / elliptical', sets: 1, reps: '25 min' } ] },
      { day: 'Sat', focus: 'Light Full Body', exercises: [
        { name: 'Machine circuit', sets: 3, reps: '12 each' } ] },
      { day: 'Sun', focus: 'Rest', exercises: [ { name: 'Full rest day', sets: 1, reps: '-' } ] }
    ]
  }
};

function renderWorkoutPlan(goal, location) {
  const plan = WORKOUT_PLANS[goal][location];
  const container = $('#workout-plan-output');
  container.innerHTML = '';
  plan.forEach(day => {
    const card = document.createElement('div');
    card.className = 'plan-card';
    const list = day.exercises
      .map(ex => `<li><span>${ex.name}</span><span class="plan-tag">${ex.sets} x ${ex.reps}</span></li>`)
      .join('');
    card.innerHTML = `<h4>${day.day} — ${day.focus}</h4><ul class="plan-list">${list}</ul>`;
    container.appendChild(card);
  });
}

$('#btn-gen-workout').addEventListener('click', () => {
  if (!currentData.profile) {
    alert('Set your goal in "Goal & Body" first.');
    return;
  }
  const location = $('#workout-location').value;
  renderWorkoutPlan(currentData.profile.goal, location);
  currentData.lastWorkoutPlan = {
    goal: currentData.profile.goal,
    location,
    generatedAt: new Date().toISOString(),
    flagged: false
  };
  persist();
});

/* ---------------------------------------------------------------------
   7. DIET PLAN GENERATOR
   --------------------------------------------------------------------- */
const MEAL_DB = [
  // breakfast
  { name: 'Greek yogurt, berries & granola', type: 'breakfast', calories: 350, protein: 24, tags: ['dairy'] },
  { name: 'Oatmeal with banana & peanut butter', type: 'breakfast', calories: 420, protein: 14, tags: ['nuts'] },
  { name: 'Veggie scramble (eggs, spinach, tomato)', type: 'breakfast', calories: 380, protein: 26, tags: [] },
  { name: 'Tofu scramble with whole-grain toast', type: 'breakfast', calories: 400, protein: 22, tags: ['gluten'] },
  { name: 'Smoothie (oat milk, spinach, protein powder)', type: 'breakfast', calories: 320, protein: 28, tags: [] },
  { name: 'Rice cakes with almond butter & apple', type: 'breakfast', calories: 300, protein: 8, tags: ['nuts'] },

  // lunch
  { name: 'Grilled chicken, quinoa & roasted veg', type: 'lunch', calories: 550, protein: 42, tags: ['meat'] },
  { name: 'Chickpea & feta salad', type: 'lunch', calories: 480, protein: 20, tags: ['dairy'] },
  { name: 'Turkey wrap with whole-wheat tortilla', type: 'lunch', calories: 520, protein: 34, tags: ['meat', 'gluten'] },
  { name: 'Lentil & vegetable curry with rice', type: 'lunch', calories: 500, protein: 22, tags: [] },
  { name: 'Tuna salad on mixed greens', type: 'lunch', calories: 430, protein: 36, tags: ['meat'] },
  { name: 'Black bean & sweet potato bowl', type: 'lunch', calories: 470, protein: 18, tags: [] },

  // dinner
  { name: 'Baked salmon, asparagus & brown rice', type: 'dinner', calories: 600, protein: 40, tags: ['meat'] },
  { name: 'Stir-fried tofu & vegetables', type: 'dinner', calories: 480, protein: 24, tags: [] },
  { name: 'Lean beef stir fry with broccoli', type: 'dinner', calories: 580, protein: 38, tags: ['meat'] },
  { name: 'Zucchini noodles with turkey meatballs', type: 'dinner', calories: 520, protein: 36, tags: ['meat'] },
  { name: 'Chickpea pasta with tomato sauce', type: 'dinner', calories: 540, protein: 24, tags: [] },
  { name: 'Grilled paneer & vegetable skewers', type: 'dinner', calories: 510, protein: 26, tags: ['dairy'] },

  // snack
  { name: 'Apple with almond butter', type: 'snack', calories: 200, protein: 5, tags: ['nuts'] },
  { name: 'Protein shake', type: 'snack', calories: 180, protein: 25, tags: ['dairy'] },
  { name: 'Carrot sticks & hummus', type: 'snack', calories: 150, protein: 5, tags: [] },
  { name: 'Rice crackers with hummus', type: 'snack', calories: 170, protein: 4, tags: [] },
  { name: 'Boiled eggs (2)', type: 'snack', calories: 150, protein: 12, tags: [] },
  { name: 'Trail mix', type: 'snack', calories: 220, protein: 6, tags: ['nuts'] }
];

// filter out meals that conflict with the user's stated restriction
function filterByAllergy(meals, allergy) {
  if (allergy === 'none') return meals;
  if (allergy === 'vegetarian') return meals.filter(m => !m.tags.includes('meat'));
  return meals.filter(m => !m.tags.includes(allergy));
}

// pick, for each meal type, whichever option lands closest to that meal's calorie share
function buildDietPlan(targetCalories, allergy) {
  const mealTypes = ['breakfast', 'lunch', 'dinner', 'snack'];
  const shareOf = { breakfast: 0.28, lunch: 0.34, dinner: 0.30, snack: 0.08 };

  const chosen = mealTypes.map(type => {
    const options = filterByAllergy(MEAL_DB.filter(m => m.type === type), allergy);
    const idealCalories = targetCalories * shareOf[type];
    // closest match by calorie distance
    return options.reduce((best, meal) =>
      Math.abs(meal.calories - idealCalories) < Math.abs(best.calories - idealCalories) ? meal : best
    , options[0]);
  });

  return chosen;
}

function renderDietPlan(meals, targetCalories) {
  const container = $('#diet-plan-output');
  container.innerHTML = '';

  const totalCalories = meals.reduce((sum, m) => sum + m.calories, 0);
  const totalProtein = meals.reduce((sum, m) => sum + m.protein, 0);

  const summary = document.createElement('div');
  summary.className = 'plan-card';
  summary.innerHTML = `<h4>Daily totals</h4>
    <ul class="plan-list">
      <li><span>Calories</span><span class="plan-tag">${totalCalories} / ${targetCalories} kcal</span></li>
      <li><span>Protein</span><span class="plan-tag">${totalProtein} g</span></li>
    </ul>`;
  container.appendChild(summary);

  meals.forEach(meal => {
    const card = document.createElement('div');
    card.className = 'plan-card';
    card.innerHTML = `<h4>${meal.type}</h4>
      <ul class="plan-list">
        <li><span>${meal.name}</span><span class="plan-tag">${meal.calories} kcal</span></li>
        <li><span>Protein</span><span class="plan-tag">${meal.protein} g</span></li>
      </ul>`;
    container.appendChild(card);
  });
}

$('#btn-gen-diet').addEventListener('click', () => {
  if (!currentData.profile) {
    alert('Set your goal in "Goal & Body" first.');
    return;
  }
  const tdee = computeTDEE(currentData.profile);
  const target = goalCalories(tdee, currentData.profile.goal);
  const meals = buildDietPlan(target, currentData.profile.allergy);
  renderDietPlan(meals, target);
  currentData.lastDietPlan = {
    targetCalories: target,
    meals,
    generatedAt: new Date().toISOString(),
    flagged: false
  };
  persist();
});

/* ---------------------------------------------------------------------
   8. DAILY HABIT TRACKER
   --------------------------------------------------------------------- */
const WATER_GOAL = 8;

function getTodayHabits() {
  const key = todayStr();
  if (!currentData.habits[key]) {
    currentData.habits[key] = {
      water: 0,
      meals: { breakfast: false, lunch: false, dinner: false, snack: false },
      workout: null, // 'yes' | 'no' | null
      sleep: 7
    };
  }
  return currentData.habits[key];
}

function habitCompletionPercent(entry) {
  let total = 0, done = 0;

  total += 1; done += entry.water >= WATER_GOAL ? 1 : 0;
  Object.values(entry.meals).forEach(v => { total += 1; done += v ? 1 : 0; });
  total += 1; done += entry.workout === 'yes' ? 1 : 0;
  total += 1; done += entry.sleep >= 7 ? 1 : 0;

  return Math.round((done / total) * 100);
}

function recalcStreak() {
  // walk backwards from today counting consecutive days with >=50% completion
  let count = 0;
  let cursor = 0;
  while (true) {
    const key = todayStr(-cursor);
    const entry = currentData.habits[key];
    if (entry && habitCompletionPercent(entry) >= 50) {
      count += 1;
      cursor += 1;
    } else {
      break;
    }
  }
  currentData.streak = { count, lastDate: todayStr() };
}

function renderHabitsView() {
  $('#habit-date-label').textContent = new Date().toLocaleDateString(undefined, {
    weekday: 'long', month: 'short', day: 'numeric'
  });

  const entry = getTodayHabits();

  // water glasses
  const waterEl = $('#water-tracker');
  waterEl.innerHTML = '';
  for (let i = 1; i <= WATER_GOAL; i++) {
    const glass = document.createElement('button');
    glass.type = 'button';
    glass.className = 'water-glass' + (i <= entry.water ? ' filled' : '');
    glass.textContent = i;
    glass.addEventListener('click', () => {
      entry.water = (entry.water === i) ? i - 1 : i; // clicking the filled one un-fills from there
      persist();
      renderHabitsView();
      renderDashboard();
    });
    waterEl.appendChild(glass);
  }
  $('#water-summary').textContent = `${entry.water} / ${WATER_GOAL} glasses`;

  // meals
  $$('#meal-checklist input[type=checkbox]').forEach(box => {
    box.checked = entry.meals[box.dataset.meal];
    box.onchange = () => {
      entry.meals[box.dataset.meal] = box.checked;
      persist();
      updateHabitStats();
    };
  });

  // workout toggle
  $('#btn-workout-yes').classList.toggle('active', entry.workout === 'yes');
  $('#btn-workout-no').classList.toggle('active', entry.workout === 'no');

  // sleep slider
  $('#sleep-slider').value = entry.sleep;
  $('#sleep-value').textContent = entry.sleep;

  updateHabitStats();
}

$('#btn-workout-yes').addEventListener('click', () => {
  getTodayHabits().workout = 'yes';
  persist();
  renderHabitsView();
  renderDashboard();
});
$('#btn-workout-no').addEventListener('click', () => {
  getTodayHabits().workout = 'no';
  persist();
  renderHabitsView();
  renderDashboard();
});
$('#sleep-slider').addEventListener('input', e => {
  getTodayHabits().sleep = Number(e.target.value);
  $('#sleep-value').textContent = e.target.value;
});
$('#sleep-slider').addEventListener('change', () => {
  persist();
  updateHabitStats();
  renderDashboard();
});

function updateHabitStats() {
  const entry = getTodayHabits();
  recalcStreak();
  persist();
  $('#habit-streak').textContent = currentData.streak.count;
  $('#habit-complete').textContent = `${habitCompletionPercent(entry)}%`;
}

/* ---------------------------------------------------------------------
   9. PROGRESS DASHBOARD
   --------------------------------------------------------------------- */
$('#btn-log-weight').addEventListener('click', () => {
  const weight = Number($('#progress-weight').value);
  if (!weight) return;
  const today = todayStr();

  const existing = currentData.progressLog.find(e => e.date === today);
  if (existing) {
    existing.weight = weight;
  } else {
    currentData.progressLog.push({ date: today, weight });
  }
  currentData.progressLog.sort((a, b) => a.date.localeCompare(b.date));
  persist();
  $('#progress-weight').value = '';
  renderProgressView();
  renderDashboard();
});

function renderProgressView() {
  const log = currentData.progressLog.slice(-10); // last 10 entries
  const chart = $('#progress-chart');
  const table = $('#progress-table');
  chart.innerHTML = '';
  table.innerHTML = '';

  if (log.length === 0) {
    chart.innerHTML = '<p class="dash-goal-text">No entries yet — log your weight above.</p>';
    $('#progress-insight').textContent = 'Log at least two entries to see a trend insight.';
    return;
  }

  const max = Math.max(...log.map(e => e.weight));
  const min = Math.min(...log.map(e => e.weight));
  const range = Math.max(max - min, 1);

  log.forEach(entry => {
    const heightPct = 15 + ((entry.weight - min) / range) * 85; // keep bars visible even near-flat
    const col = document.createElement('div');
    col.className = 'bar-col';
    col.innerHTML = `<div class="bar" style="height:${heightPct}%;"></div>
      <span class="bar-label">${entry.date.slice(5)}</span>`;
    chart.appendChild(col);

    const row = document.createElement('div');
    row.className = 'progress-row';
    row.innerHTML = `<span>${entry.date}</span><span>${entry.weight} kg</span>`;
    table.appendChild(row);
  });

  if (log.length >= 2) {
    const first = log[0].weight;
    const last = log[log.length - 1].weight;
    const diff = (last - first).toFixed(1);
    let msg;
    if (Math.abs(diff) < 0.2) {
      msg = `Your weight has stayed essentially flat (${diff > 0 ? '+' : ''}${diff} kg) over this period.`;
    } else if (diff < 0) {
      msg = `You're down ${Math.abs(diff)} kg over this period — consistent with a weight-loss trend.`;
    } else {
      msg = `You're up ${diff} kg over this period — consistent with a weight-gain trend.`;
    }
    $('#progress-insight').textContent = msg;
  }
}

/* ---------------------------------------------------------------------
   10. DASHBOARD
   --------------------------------------------------------------------- */
const GOAL_LABELS = {
  loss: 'Weight Loss', gain: 'Weight Gain', muscle: 'Build Muscle', maintain: 'Maintenance'
};

function computeFitnessScore() {
  const dates = Object.keys(currentData.habits)
    .sort()
    .slice(-7);
  if (dates.length === 0) return 0;
  const avg = dates.reduce((sum, d) => sum + habitCompletionPercent(currentData.habits[d]), 0) / dates.length;
  return Math.round(avg);
}

function renderDashboard() {
  recalcStreak();
  $('#dash-streak').textContent = currentData.streak.count;
  $('#dash-score').textContent = computeFitnessScore();

  const noteBanner = $('#dash-admin-note');
  if (currentData.profile && currentData.profile.adminNote) {
    noteBanner.classList.remove('hidden');
    noteBanner.innerHTML = `<strong>Note from your coach:</strong> ${currentData.profile.adminNote}`;
  } else {
    noteBanner.classList.add('hidden');
  }

  if (currentData.profile) {
    const tdee = computeTDEE(currentData.profile);
    const target = goalCalories(tdee, currentData.profile.goal);
    const bmi = computeBMI(currentData.profile.height, currentData.profile.weight);
    $('#dash-calories').textContent = target;
    $('#dash-bmi').textContent = bmi.toFixed(1);
    $('#dash-bmi-tag').textContent = bmiTag(bmi);
    $('#dash-goal-text').textContent =
      `Goal: ${GOAL_LABELS[currentData.profile.goal]}. Target intake: ${target} kcal/day.`;
  } else {
    $('#dash-calories').textContent = '—';
    $('#dash-bmi').textContent = '—';
    $('#dash-bmi-tag').textContent = 'not set';
    $('#dash-goal-text').textContent = 'No goal selected yet.';
  }

  const entry = getTodayHabits();
  const list = $('#dash-today-list');
  list.innerHTML = '';
  const rows = [
    ['Water', `${entry.water}/${WATER_GOAL}`],
    ['Meals logged', `${Object.values(entry.meals).filter(Boolean).length}/4`],
    ['Workout', entry.workout === 'yes' ? 'Done' : entry.workout === 'no' ? 'Not yet' : '—'],
    ['Sleep', `${entry.sleep} hrs`]
  ];
  rows.forEach(([label, val]) => {
    const row = document.createElement('div');
    row.className = 'mini-habit-row';
    row.innerHTML = `<span>${label}</span><span>${val}</span>`;
    list.appendChild(row);
  });

  if (currentData.progressLog.length > 0) {
    const last = currentData.progressLog[currentData.progressLog.length - 1];
    $('#dash-trend-summary').textContent = `Latest logged weight: ${last.weight} kg on ${last.date}.`;
  } else {
    $('#dash-trend-summary').textContent = 'No progress logged yet.';
  }
}

/* ---------------------------------------------------------------------
   11. CHATBOT (predefined / keyword-matched responses)
   --------------------------------------------------------------------- */
const CHAT_RULES = [
  { keywords: ['hello', 'hi', 'hey'], reply: () => "Hey! I'm your coach bot. Ask me about your streak, BMI, calories, or your workout/diet plan." },
  { keywords: ['streak'], reply: () => `You're currently on a ${currentData.streak.count}-day streak. Keep at least half your daily goals done to keep it alive.` },
  { keywords: ['bmi'], reply: () => {
      if (!currentData.profile) return "You haven't saved your body stats yet — do that on the Goal & Body page first.";
      const bmi = computeBMI(currentData.profile.height, currentData.profile.weight);
      return `Your BMI is ${bmi.toFixed(1)} (${bmiTag(bmi)}). Remember, BMI is a rough screening number, not a full picture of health.`;
    } },
  { keywords: ['calorie', 'calories', 'tdee'], reply: () => {
      if (!currentData.profile) return "Save your body stats first so I can estimate your calories.";
      const tdee = computeTDEE(currentData.profile);
      const target = goalCalories(tdee, currentData.profile.goal);
      return `Your maintenance is about ${Math.round(tdee)} kcal/day. For your goal, aim for roughly ${target} kcal/day.`;
    } },
  { keywords: ['goal'], reply: () => currentData.profile
      ? `Your current goal is ${GOAL_LABELS[currentData.profile.goal]}. You can change it anytime on the Goal & Body page.`
      : "You haven't picked a goal yet — head to the Goal & Body page to set one." },
  { keywords: ['workout', 'exercise', 'training'], reply: () => "Open the Workout Plan page and pick Home or Gym — I'll generate a 7-day split based on your goal." },
  { keywords: ['diet', 'meal', 'food', 'eat'], reply: () => "Open the Diet Plan page and hit 'Generate' — it'll build a day of meals around your target calories and any allergy setting." },
  { keywords: ['water'], reply: () => {
      const entry = getTodayHabits();
      return `You've logged ${entry.water} of ${WATER_GOAL} glasses today. Tap the glasses on the Habit Tracker page to update it.`;
    } },
  { keywords: ['sleep'], reply: () => `You logged ${getTodayHabits().sleep} hours of sleep today. Aim for 7+ for best recovery.` },
  { keywords: ['help'], reply: () => "Try asking me about: streak, bmi, calories, goal, workout, diet, water, or sleep." },
  { keywords: ['thanks', 'thank you'], reply: () => "Anytime — go crush today's session." }
];

function botReply(message) {
  const lower = message.toLowerCase();
  const rule = CHAT_RULES.find(r => r.keywords.some(k => lower.includes(k)));
  return rule ? rule.reply() : "I didn't quite catch that. Try 'help' to see what I can answer.";
}

function renderChat() {
  const win = $('#chat-window');
  win.innerHTML = '';
  if (currentData.chat.length === 0) {
    currentData.chat.push({ from: 'bot', text: "Hi, I'm your AI coach bot. Ask me about your streak, BMI, calories, or plans." });
    persist();
  }
  currentData.chat.forEach(msg => appendChatBubble(msg.from, msg.text, false));
  win.scrollTop = win.scrollHeight;
}

function appendChatBubble(from, text, scroll = true) {
  const win = $('#chat-window');
  const bubble = document.createElement('div');
  bubble.className = `chat-msg ${from}`;
  bubble.textContent = text;
  win.appendChild(bubble);
  if (scroll) win.scrollTop = win.scrollHeight;
}

$('#form-chat').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('#chat-input');
  const text = input.value.trim();
  if (!text) return;

  currentData.chat.push({ from: 'user', text });
  appendChatBubble('user', text);
  input.value = '';

  const reply = botReply(text);
  currentData.chat.push({ from: 'bot', text: reply });
  appendChatBubble('bot', reply);

  persist();
});

/* =========================================================================
   13. ADMIN PANEL
   ========================================================================= */

// build a combined view of every non-admin user + their stored data
function getAllUserRecords() {
  return loadUsers()
    .filter(u => u.role !== 'admin')
    .map(u => ({ account: u, data: loadUserData(u.email) }));
}

function isRecentlyActive(data) {
  if (!data.lastLogin) return false;
  const daysSince = (Date.now() - new Date(data.lastLogin).getTime()) / 86400000;
  return daysSince <= 7;
}

/* ---------- 13.1 User Management ---------- */
function renderAdminUsers(filterText = '') {
  const records = getAllUserRecords();

  const summary = $('#admin-users-summary');
  summary.innerHTML = '';
  const activeCount = records.filter(r => isRecentlyActive(r.data)).length;
  const bannedCount = records.filter(r => r.account.banned).length;
  [
    ['Total Users', records.length, ''],
    ['Active (7d)', activeCount, 'accent-cool'],
    ['Banned', bannedCount, 'accent-hot']
  ].forEach(([label, val, cls]) => {
    const card = document.createElement('div');
    card.className = `readout-card ${cls}`;
    card.innerHTML = `<span class="readout-label">${label}</span><span class="readout-value">${val}</span>`;
    summary.appendChild(card);
  });

  const table = $('#admin-users-table');
  table.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'admin-row admin-row-head';
  head.innerHTML = `<span>Name</span><span>Email</span><span>Last login</span><span>Streak</span><span>Score</span><span>Actions</span>`;
  table.appendChild(head);

  const query = filterText.trim().toLowerCase();
  const filtered = records.filter(r =>
    !query || r.account.name.toLowerCase().includes(query) || r.account.email.toLowerCase().includes(query)
  );

  if (filtered.length === 0) {
    table.innerHTML += `<p class="dash-goal-text">No matching users.</p>`;
    return;
  }

  filtered.forEach(({ account, data }) => {
    const dates = Object.keys(data.habits).sort().slice(-7);
    const avgScore = dates.length
      ? Math.round(dates.reduce((s, d) => s + habitCompletionPercent(data.habits[d]), 0) / dates.length)
      : 0;
    const lastLoginLabel = data.lastLogin ? new Date(data.lastLogin).toLocaleDateString() : 'never';

    const row = document.createElement('div');
    row.className = 'admin-row';
    row.innerHTML = `
      <span class="admin-cell-name">${account.name}</span>
      <span class="admin-cell-sub">${account.email}</span>
      <span>${lastLoginLabel}</span>
      <span>${data.streak.count}d</span>
      <span>${avgScore}%</span>
      <span></span>
    `;
    const actionsCell = row.lastElementChild;

    const banBtn = document.createElement('button');
    banBtn.className = `btn btn-sm ${account.banned ? 'btn-toggle active' : 'btn-ghost'}`;
    banBtn.textContent = account.banned ? 'Unban' : 'Ban';
    banBtn.addEventListener('click', () => {
      const users = loadUsers();
      const u = users.find(x => x.email === account.email);
      u.banned = !u.banned;
      saveUsers(users);
      logAdminAction(u.banned ? 'Ban user' : 'Unban user', account.email);
      renderAdminUsers($('#admin-user-search').value);
    });
    actionsCell.appendChild(banBtn);

    table.appendChild(row);
  });
}
$('#admin-user-search').addEventListener('input', e => renderAdminUsers(e.target.value));

/* ---------- 13.2 Analytics ---------- */
function renderAdminAnalytics() {
  const records = getAllUserRecords();
  const cards = $('#admin-analytics-cards');
  cards.innerHTML = '';

  const totalUsers = records.length;
  const withProfile = records.filter(r => r.data.profile).length;
  const totalChatMsgs = records.reduce((s, r) => s + r.data.chat.length, 0);
  const avgScore = totalUsers
    ? Math.round(records.reduce((s, r) => {
        const dates = Object.keys(r.data.habits).sort().slice(-7);
        const score = dates.length
          ? dates.reduce((ss, d) => ss + habitCompletionPercent(r.data.habits[d]), 0) / dates.length
          : 0;
        return s + score;
      }, 0) / totalUsers)
    : 0;

  [
    ['Total Users', totalUsers, ''],
    ['Onboarded (goal set)', `${withProfile}/${totalUsers || 0}`, 'accent-cool'],
    ['Avg Fitness Score', `${avgScore}%`, 'accent-warn'],
    ['Chatbot Messages', totalChatMsgs, 'accent-hot']
  ].forEach(([label, val, cls]) => {
    const card = document.createElement('div');
    card.className = `readout-card ${cls}`;
    card.innerHTML = `<span class="readout-label">${label}</span><span class="readout-value">${val}</span>`;
    cards.appendChild(card);
  });

  const dist = { loss: 0, gain: 0, muscle: 0, maintain: 0, none: 0 };
  records.forEach(r => {
    if (r.data.profile) dist[r.data.profile.goal] += 1;
    else dist.none += 1;
  });
  const distEl = $('#admin-goal-distribution');
  distEl.innerHTML = Object.entries(dist).map(([goal, count]) => `
    <div class="mini-habit-row">
      <span>${goal === 'none' ? 'No goal set' : GOAL_LABELS[goal]}</span>
      <span>${count}</span>
    </div>`).join('');
}

/* ---------- 13.3 AI Output Monitoring ---------- */
function renderAdminAI() {
  const records = getAllUserRecords().filter(r => r.data.lastWorkoutPlan || r.data.lastDietPlan);
  const list = $('#admin-ai-list');
  list.innerHTML = '';

  if (records.length === 0) {
    list.innerHTML = `<p class="dash-goal-text">No AI-generated plans yet — users haven't generated a workout or diet plan.</p>`;
    return;
  }

  records.forEach(({ account, data }) => {
    const card = document.createElement('div');
    card.className = 'admin-detail-card';

    let workoutHtml = '<p class="admin-detail-meta">No workout plan generated.</p>';
    if (data.lastWorkoutPlan) {
      const wp = data.lastWorkoutPlan;
      workoutHtml = `<p class="admin-detail-meta">Workout: ${GOAL_LABELS[wp.goal]} · ${wp.location} · generated ${new Date(wp.generatedAt).toLocaleString()}
        ${wp.flagged ? '<span class="badge badge-danger">Flagged</span>' : ''}</p>`;
    }

    let dietHtml = '<p class="admin-detail-meta">No diet plan generated.</p>';
    if (data.lastDietPlan) {
      const dp = data.lastDietPlan;
      dietHtml = `<p class="admin-detail-meta">Diet: ${dp.targetCalories} kcal target · generated ${new Date(dp.generatedAt).toLocaleString()}
        ${dp.flagged ? '<span class="badge badge-danger">Flagged</span>' : ''}</p>
        <ul class="plan-list">${dp.meals.map(m => `<li><span>${m.name}</span><span class="plan-tag">${m.calories} kcal</span></li>`).join('')}</ul>`;
    }

    card.innerHTML = `<h4>${account.name} — ${account.email}</h4>${workoutHtml}${dietHtml}`;

    const actions = document.createElement('div');
    actions.className = 'admin-actions';

    if (data.lastWorkoutPlan) {
      const flagWorkoutBtn = document.createElement('button');
      flagWorkoutBtn.className = 'btn btn-sm btn-ghost';
      flagWorkoutBtn.textContent = data.lastWorkoutPlan.flagged ? 'Unflag workout' : 'Flag workout';
      flagWorkoutBtn.addEventListener('click', () => {
        data.lastWorkoutPlan.flagged = !data.lastWorkoutPlan.flagged;
        saveUserData(account.email, data);
        logAdminAction(data.lastWorkoutPlan.flagged ? 'Flag workout output' : 'Unflag workout output', account.email);
        renderAdminAI();
      });
      actions.appendChild(flagWorkoutBtn);
    }
    if (data.lastDietPlan) {
      const flagDietBtn = document.createElement('button');
      flagDietBtn.className = 'btn btn-sm btn-ghost';
      flagDietBtn.textContent = data.lastDietPlan.flagged ? 'Unflag diet' : 'Flag diet';
      flagDietBtn.addEventListener('click', () => {
        data.lastDietPlan.flagged = !data.lastDietPlan.flagged;
        saveUserData(account.email, data);
        logAdminAction(data.lastDietPlan.flagged ? 'Flag diet output' : 'Unflag diet output', account.email);
        renderAdminAI();
      });
      actions.appendChild(flagDietBtn);
    }
    card.appendChild(actions);
    list.appendChild(card);
  });
}

/* ---------- 13.4 Plan Management / Overrides ---------- */
function renderAdminPlans() {
  const records = getAllUserRecords().filter(r => r.data.profile);
  const list = $('#admin-plans-list');
  list.innerHTML = '';

  if (records.length === 0) {
    list.innerHTML = `<p class="dash-goal-text">No users have set a goal yet.</p>`;
    return;
  }

  records.forEach(({ account, data }) => {
    const card = document.createElement('div');
    card.className = 'admin-detail-card';
    card.innerHTML = `<h4>${account.name}</h4>
      <p class="admin-detail-meta">${account.email} · current goal: ${GOAL_LABELS[data.profile.goal]}</p>`;

    const select = document.createElement('select');
    Object.entries(GOAL_LABELS).forEach(([val, label]) => {
      const opt = document.createElement('option');
      opt.value = val; opt.textContent = label;
      if (val === data.profile.goal) opt.selected = true;
      select.appendChild(opt);
    });
    card.appendChild(select);

    const note = document.createElement('textarea');
    note.className = 'note-input';
    note.placeholder = 'Coaching note shown on the user\'s dashboard...';
    note.value = data.profile.adminNote || '';
    card.appendChild(note);

    const actions = document.createElement('div');
    actions.className = 'admin-actions';
    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn btn-sm btn-primary';
    saveBtn.textContent = 'Save override';
    saveBtn.addEventListener('click', () => {
      data.profile.goal = select.value;
      data.profile.adminNote = note.value.trim();
      saveUserData(account.email, data);
      logAdminAction('Plan override saved', `${account.email} → ${GOAL_LABELS[select.value]}`);
      renderAdminPlans();
    });
    actions.appendChild(saveBtn);
    card.appendChild(actions);

    list.appendChild(card);
  });
}

/* ---------- 13.5 Chat Moderation ---------- */
function renderAdminChat() {
  const records = getAllUserRecords().filter(r => r.data.chat.length > 0);
  const list = $('#admin-chat-list');
  list.innerHTML = '';

  if (records.length === 0) {
    list.innerHTML = `<p class="dash-goal-text">No chatbot conversations yet.</p>`;
    return;
  }

  records.forEach(({ account, data }) => {
    const card = document.createElement('div');
    card.className = 'admin-detail-card';
    card.innerHTML = `<h4>${account.name}</h4>
      <p class="admin-detail-meta">${account.email} · ${data.chat.length} messages</p>`;

    const transcript = document.createElement('div');
    transcript.className = 'chat-transcript';
    transcript.innerHTML = data.chat.map(m =>
      `<div class="chat-msg ${m.from}">${m.text}</div>`
    ).join('');
    card.appendChild(transcript);

    const actions = document.createElement('div');
    actions.className = 'admin-actions';
    const clearBtn = document.createElement('button');
    clearBtn.className = 'btn btn-sm btn-ghost';
    clearBtn.textContent = 'Clear conversation';
    clearBtn.addEventListener('click', () => {
      data.chat = [];
      saveUserData(account.email, data);
      logAdminAction('Cleared chat history', account.email);
      renderAdminChat();
    });
    actions.appendChild(clearBtn);
    card.appendChild(actions);

    list.appendChild(card);
  });
}

/* ---------- 13.6 Reports & Logs ---------- */
function renderAdminLogs() {
  const logs = loadAdminLogs();
  const el = $('#admin-logs-list');
  if (logs.length === 0) {
    el.innerHTML = `<p class="dash-goal-text">No admin actions recorded yet.</p>`;
    return;
  }
  el.innerHTML = logs.map(l => `
    <div class="progress-row">
      <span>${l.time} — ${l.action}</span>
      <span>${l.detail}</span>
    </div>`).join('');
}

/* ---------------------------------------------------------------------
   14. INIT
   --------------------------------------------------------------------- */
const sessionRole = localStorage.getItem(SESSION_ROLE_KEY);
if (currentEmail && sessionRole === 'admin') {
  $('#view-auth').classList.remove('active');
  $('#view-auth').classList.add('hidden');
  $('#admin-shell').classList.remove('hidden');
  renderAdminUsers();
} else if (currentEmail && currentData) {
  enterApp();
}
