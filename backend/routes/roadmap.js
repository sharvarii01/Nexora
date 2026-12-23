const express = require('express');
const crypto = require('crypto');
const { protect } = require('../middleware/auth');
const { getModel } = require('../config/gemini');
const { recordActivity } = require('../services/activity');
const User = require('../models/User');
const RoadmapPlan = require('../models/RoadmapPlan');

const router = express.Router();

const isGeminiConfigured = () =>
  Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here');

const safeParseJson = (text) => {
  const cleaned = String(text || '').replace(/```json\n?|```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('Could not parse roadmap JSON from AI.');
  }
};

function computeWeeksWithDates(rawWeeks, startDate) {
  return rawWeeks.map((w, idx) => {
    const s = new Date(startDate);
    s.setUTCDate(s.getUTCDate() + idx * 7);
    const e = new Date(s);
    e.setUTCDate(e.getUTCDate() + 6);

    const tasks = Array.isArray(w.tasks)
      ? w.tasks.map((t) => {
          if (typeof t === 'string') {
            return {
              id: crypto.randomUUID(),
              title: t,
              completed: false,
              completedAt: null,
            };
          }
          return {
            id: t.id || crypto.randomUUID(),
            title: String(t.title || ''),
            completed: Boolean(t.completed),
            completedAt: t.completedAt || null,
          };
        })
      : [];

    return {
      week: Number(w.week) || idx + 1,
      theme: String(w.theme || `Week ${idx + 1}`),
      startDate: s,
      endDate: e,
      goals: Array.isArray(w.goals) ? w.goals.map(String) : [],
      topics: Array.isArray(w.topics) ? w.topics.map(String) : [],
      resources: Array.isArray(w.resources)
        ? w.resources.map((r) => ({
            title: String(r.title || ''),
            type: String(r.type || 'practice'),
            url: String(r.url || ''),
          }))
        : [],
      tasks,
      estimatedHours: Number(w.estimatedHours) || 8,
    };
  });
}

function detectBehind(plan) {
  if (!plan?.weeks?.length) return { behindCount: 0, isBehind: false };
  const now = Date.now();
  let behindCount = 0;
  for (const w of plan.weeks) {
    if (w.endDate && new Date(w.endDate).getTime() < now) {
      behindCount += (w.tasks || []).filter((t) => !t.completed).length;
    }
  }
  return { behindCount, isBehind: behindCount > 0 };
}

// GET /api/roadmap
router.get('/', protect, async (req, res) => {
  try {
    const plan = await RoadmapPlan.findOne({ user: req.user._id }).lean();
    if (!plan) {
      return res.json({ success: true, roadmap: null, behind: { behindCount: 0, isBehind: false } });
    }
    return res.json({ success: true, roadmap: plan, behind: detectBehind(plan) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/roadmap/generate
router.post('/generate', protect, async (req, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(400).json({ success: false, message: 'Gemini API key is not configured.' });
    }

    const user = req.user;
    const {
      targetRole,
      targetCompany = '',
      deadline = '',
      weeklyHours = 10,
      weakAreas = [],
      timelineWeeks,
    } = req.body || {};

    const safeRole = String(targetRole || user.targetRole || 'Software Engineer').trim().slice(0, 120);
    const safeHours = Math.min(60, Math.max(2, Number(weeklyHours) || 10));
    const safeWeak = Array.isArray(weakAreas)
      ? weakAreas.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 10)
      : String(weakAreas || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10);

    let deadlineDate = null;
    let weeksCount = Math.min(24, Math.max(2, Number(timelineWeeks) || 8));
    if (deadline) {
      const d = new Date(deadline);
      if (!Number.isNaN(d.getTime()) && d.getTime() > Date.now()) {
        deadlineDate = d;
        const diffDays = Math.ceil((d.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
        weeksCount = Math.min(24, Math.max(2, Math.ceil(diffDays / 7)));
      }
    }
    if (!deadlineDate) {
      deadlineDate = new Date();
      deadlineDate.setUTCDate(deadlineDate.getUTCDate() + weeksCount * 7);
    }

    const model = getModel();
    const prompt = `Create a practical, week-by-week placement preparation roadmap.

Student Context:
- Target Role: ${safeRole}
- Target Company: ${targetCompany || 'Top tech companies'}
- Timeline: ${weeksCount} weeks (Deadline: ${deadlineDate.toISOString().slice(0, 10)})
- Weekly Hours Available: ${safeHours} hours/week
- Weak Areas to Prioritize: ${safeWeak.length ? safeWeak.join(', ') : 'None specified'}
- Resume Score: ${user.resumeAnalysis?.overallScore || 'Not analyzed'}

Return ONLY valid JSON:
{
  "title": "<personalized title>",
  "summary": "<2 sentence overview>",
  "weeks": [
    {
      "week": <1..${weeksCount}>,
      "theme": "<focus theme>",
      "goals": ["<goal>", ...],
      "topics": ["<topic>", ...],
      "resources": [{ "title": "<resource>", "type": "article|video|course|practice", "url": "" }],
      "tasks": ["<concrete checkable task 1>", "<task 2>", "<task 3>", "<task 4>"],
      "estimatedHours": <number <= ${safeHours}>
    }
  ],
  "milestones": [
    { "week": <number>, "title": "<milestone title>", "description": "<measurable outcome>" }
  ],
  "skillGaps": ["<skill>", ...],
  "keyFocusAreas": ["<area>", ...]
}`;

    const result = await model.generateContent(prompt);
    const parsed = safeParseJson(result.response.text());
    const startDate = new Date();
    startDate.setUTCHours(0, 0, 0, 0);

    const weeks = computeWeeksWithDates(parsed.weeks || [], startDate);
    const milestones = Array.isArray(parsed.milestones)
      ? parsed.milestones.map((m) => ({
          week: Number(m.week) || 1,
          title: String(m.title || ''),
          description: String(m.description || ''),
          completed: false,
        }))
      : [];

    const plan = await RoadmapPlan.findOneAndUpdate(
      { user: req.user._id },
      {
        title: String(parsed.title || `${safeRole} Roadmap`),
        summary: String(parsed.summary || ''),
        targetRole: safeRole,
        targetCompany: String(targetCompany || '').trim(),
        deadline: deadlineDate,
        weeklyHours: safeHours,
        weakAreas: safeWeak,
        skillGaps: Array.isArray(parsed.skillGaps) ? parsed.skillGaps.map(String) : [],
        keyFocusAreas: Array.isArray(parsed.keyFocusAreas) ? parsed.keyFocusAreas.map(String) : [],
        milestones,
        weeks,
      },
      { upsert: true, returnDocument: 'after' }
    );

    await User.findByIdAndUpdate(req.user._id, { roadmap: weeks });

    try {
      await recordActivity({
        userId: req.user._id,
        type: 'roadmap',
        action: 'roadmap_generated',
        title: `Roadmap: ${plan.title}`,
        points: 10,
        metadata: { weeks: weeks.length, weeklyHours: safeHours },
      });
    } catch {}

    return res.json({ success: true, roadmap: plan, behind: detectBehind(plan), pointsAwarded: 10 });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH /api/roadmap/task — toggle checkable weekly task
router.patch('/task', protect, async (req, res) => {
  try {
    const { week, taskId, completed } = req.body || {};
    const plan = await RoadmapPlan.findOne({ user: req.user._id });
    if (!plan) return res.status(404).json({ success: false, message: 'No roadmap found.' });

    const wk = plan.weeks.find((w) => w.week === Number(week));
    if (!wk) return res.status(404).json({ success: false, message: 'Week not found.' });
    const task = wk.tasks.find((t) => t.id === taskId);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found.' });

    const wasCompleted = task.completed;
    task.completed = Boolean(completed);
    task.completedAt = task.completed ? new Date() : null;
    await plan.save();

    let pointsAwarded = 0;
    if (!wasCompleted && task.completed) {
      pointsAwarded = 5;
      try {
        await recordActivity({
          userId: req.user._id,
          type: 'roadmap',
          action: 'milestone_completed',
          title: `Completed: ${task.title}`,
          points: pointsAwarded,
          metadata: { week: wk.week },
        });
      } catch {}
    }

    return res.json({ success: true, roadmap: plan, behind: detectBehind(plan), pointsAwarded });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH /api/roadmap/milestone — toggle major milestone
router.patch('/milestone', protect, async (req, res) => {
  try {
    const { index, completed } = req.body || {};
    const plan = await RoadmapPlan.findOne({ user: req.user._id });
    if (!plan) return res.status(404).json({ success: false, message: 'No roadmap found.' });
    if (!plan.milestones[index]) return res.status(404).json({ success: false, message: 'Milestone not found.' });

    plan.milestones[index].completed = Boolean(completed);
    await plan.save();
    return res.json({ success: true, roadmap: plan, behind: detectBehind(plan) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/roadmap/replan — re-plans remaining unfinished tasks cleanly starting today
router.post('/replan', protect, async (req, res) => {
  try {
    const plan = await RoadmapPlan.findOne({ user: req.user._id });
    if (!plan) return res.status(404).json({ success: false, message: 'No roadmap found.' });

    const unfinishedTasks = [];
    for (const w of plan.weeks) {
      for (const t of w.tasks || []) {
        if (!t.completed) unfinishedTasks.push(t.title);
      }
    }

    if (unfinishedTasks.length === 0) {
      return res.status(400).json({ success: false, message: 'All tasks are already completed!' });
    }

    const weeklyHours = Number(req.body?.weeklyHours) || plan.weeklyHours || 10;
    const deadline = req.body?.deadline ? new Date(req.body.deadline) : plan.deadline;
    const remainingDays = deadline ? Math.max(7, Math.ceil((deadline.getTime() - Date.now()) / (24 * 60 * 60 * 1000))) : 28;
    const remainingWeeks = Math.min(16, Math.max(1, Math.ceil(remainingDays / 7)));

    const startDate = new Date();
    startDate.setUTCHours(0, 0, 0, 0);

    const perWeek = Math.max(1, Math.ceil(unfinishedTasks.length / remainingWeeks));
    const replannedWeeks = [];
    for (let i = 0; i < remainingWeeks; i++) {
      const slice = unfinishedTasks.slice(i * perWeek, (i + 1) * perWeek);
      if (slice.length === 0) break;
      const origWeek = plan.weeks[Math.min(i, plan.weeks.length - 1)];
      replannedWeeks.push({
        week: i + 1,
        theme: i === 0 ? `Catch-up Sprint: ${origWeek?.theme || 'Priority Tasks'}` : origWeek?.theme || `Focused Prep Week ${i + 1}`,
        goals: origWeek?.goals || [],
        topics: origWeek?.topics || [],
        resources: origWeek?.resources || [],
        tasks: slice,
        estimatedHours: weeklyHours,
      });
    }

    plan.weeks = computeWeeksWithDates(replannedWeeks, startDate);
    plan.weeklyHours = weeklyHours;
    if (deadline) plan.deadline = deadline;
    plan.replannedCount = (plan.replannedCount || 0) + 1;
    plan.lastReplannedAt = new Date();
    await plan.save();

    await User.findByIdAndUpdate(req.user._id, { roadmap: plan.weeks });

    return res.json({ success: true, roadmap: plan, behind: detectBehind(plan) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
