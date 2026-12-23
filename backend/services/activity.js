const ActivityEvent = require('../models/ActivityEvent');
const User = require('../models/User');

const startOfUtcDay = (date) => {
  const d = new Date(date);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

/**
 * Records a user activity event, awards points server-side, and updates the user's daily streak.
 */
async function recordActivity({
  userId,
  type,
  action,
  title,
  status = 'completed',
  score = null,
  points = 0,
  metadata = {},
}) {
  const safePoints = Math.max(0, Math.round(Number(points) || 0));

  const event = await ActivityEvent.create({
    user: userId,
    type,
    action,
    title: String(title || action).slice(0, 160),
    status,
    score: typeof score === 'number' && Number.isFinite(score) ? score : null,
    points: safePoints,
    metadata,
  });

  const user = await User.findById(userId).select('streak lastActive points');
  if (user) {
    const now = new Date();
    const today = startOfUtcDay(now);
    const lastDay = user.lastActive ? startOfUtcDay(user.lastActive) : null;
    const diffDays = lastDay === null ? null : Math.round((today - lastDay) / (24 * 60 * 60 * 1000));

    let nextStreak = user.streak || 0;
    if (diffDays === null || nextStreak === 0) {
      nextStreak = 1;
    } else if (diffDays === 1) {
      nextStreak += 1;
    } else if (diffDays > 1) {
      nextStreak = 1;
    }

    const update = {
      $set: { lastActive: now, streak: nextStreak },
    };
    if (safePoints > 0) {
      update.$inc = { points: safePoints };
    }
    await User.findByIdAndUpdate(userId, update);
  }

  return event;
}

module.exports = { recordActivity };
