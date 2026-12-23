const express = require('express');
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const ActivityEvent = require('../models/ActivityEvent');

const router = express.Router();

function computeBadges(user, stats = {}) {
  const badges = [];
  if ((user.streak || 0) >= 7) badges.push('7-Day Streak');
  if ((user.streak || 0) >= 3) badges.push('Consistent');
  if (stats.coding >= 3) badges.push('Coding Ace');
  if (stats.interview >= 2) badges.push('Interview Pro');
  if (stats.assistant >= 5 || stats.pdf >= 2) badges.push('Study Scholar');
  if (user.resumeAnalysis?.overallScore >= 80) badges.push('Resume Ready');
  return badges;
}

// GET /api/leaderboard?period=weekly|monthly|all&college=...
router.get('/', protect, async (req, res) => {
  try {
    const period = ['weekly', 'monthly', 'all'].includes(req.query.period) ? req.query.period : 'all';
    const collegeFilter = String(req.query.college || '').trim();

    const userFilter = {};
    if (collegeFilter && collegeFilter !== 'All') {
      userFilter.college = collegeFilter;
    }

    const [collegesRaw, users, typeStatsAgg] = await Promise.all([
      User.distinct('college', { college: { $ne: '' } }),
      User.find(userFilter)
        .select('name avatar points streak targetRole college placementStatus resumeAnalysis')
        .lean(),
      ActivityEvent.aggregate([
        { $group: { _id: { user: '$user', type: '$type' }, count: { $sum: 1 } } },
      ]),
    ]);

    const statsByUser = new Map();
    for (const row of typeStatsAgg) {
      const uid = row._id.user.toString();
      if (!statsByUser.has(uid)) statsByUser.set(uid, {});
      statsByUser.get(uid)[row._id.type] = row.count;
    }

    // Server-side period point aggregation from ActivityEvent
    let periodPointsMap = new Map();
    if (period === 'weekly' || period === 'monthly') {
      const since = new Date();
      since.setUTCDate(since.getUTCDate() - (period === 'weekly' ? 7 : 30));
      const agg = await ActivityEvent.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$user', points: { $sum: '$points' } } },
      ]);
      periodPointsMap = new Map(agg.map((a) => [a._id.toString(), a.points || 0]));
    }

    const ranked = users
      .map((u) => {
        const uid = u._id.toString();
        const pts = period === 'all' ? u.points || 0 : periodPointsMap.get(uid) || 0;
        const badges = computeBadges(u, statsByUser.get(uid));
        return {
          _id: u._id,
          name: u.name,
          avatar: u.avatar,
          points: pts,
          allTimePoints: u.points || 0,
          streak: u.streak || 0,
          targetRole: u.targetRole,
          college: u.college,
          placementStatus: u.placementStatus,
          badges,
          isCurrentUser: uid === req.user._id.toString(),
        };
      })
      .sort((a, b) => b.points - a.points || b.streak - a.streak || b.allTimePoints - a.allTimePoints)
      .slice(0, 100)
      .map((entry, idx) => ({
        rank: idx + 1,
        ...entry,
        badges: idx < 3 && entry.points > 0 ? ['Top 3', ...entry.badges] : entry.badges,
      }));

    const currentUserRank = ranked.find((u) => u.isCurrentUser) || null;
    const colleges = collegesRaw.filter(Boolean).sort();

    res.json({
      success: true,
      period,
      college: collegeFilter || 'All',
      colleges,
      leaderboard: ranked,
      currentUserRank,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
