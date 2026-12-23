const express = require('express');
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const Submission = require('../models/Submission');
const InterviewSession = require('../models/InterviewSession');
const ActivityEvent = require('../models/ActivityEvent');
const StudyChat = require('../models/StudyChat');
const PdfDocument = require('../models/PdfDocument');
const { TrackerTask, TrackerGoal, StudySession } = require('../models/TrackerItem');

const router = express.Router();

const COMPANIES = [
  { name: 'Google', logo: '🔵', difficulty: 'Very High', domains: ['SWE', 'ML', 'Data'], rounds: ['OA', 'Technical x4', 'Behavioral'] },
  { name: 'Amazon', logo: '🟠', difficulty: 'High', domains: ['SWE', 'SDE', 'Cloud'], rounds: ['OA', 'Technical x3', 'Bar Raiser'] },
  { name: 'Microsoft', logo: '🔷', difficulty: 'High', domains: ['SWE', 'PM', 'Cloud'], rounds: ['OA', 'Technical x4', 'HR'] },
  { name: 'Meta', logo: '🔵', difficulty: 'Very High', domains: ['SWE', 'Data', 'ML'], rounds: ['OA', 'Technical x2', 'System Design', 'Behavioral'] },
  { name: 'Apple', logo: '⬛', difficulty: 'Very High', domains: ['iOS', 'SWE', 'ML'], rounds: ['Technical x5', 'Behavioral'] },
  { name: 'Infosys', logo: '🟢', difficulty: 'Medium', domains: ['SWE', 'Analyst', 'Consulting'], rounds: ['Aptitude', 'Technical', 'HR'] },
  { name: 'TCS', logo: '🔵', difficulty: 'Medium', domains: ['SWE', 'Analyst'], rounds: ['TCS NQT', 'Technical', 'HR'] },
  { name: 'Wipro', logo: '🟢', difficulty: 'Medium', domains: ['SWE', 'Analyst'], rounds: ['Aptitude', 'Technical', 'HR'] },
  { name: 'Flipkart', logo: '🟡', difficulty: 'High', domains: ['SWE', 'Data', 'PM'], rounds: ['OA', 'Technical x3', 'HR'] },
  { name: 'Razorpay', logo: '🔵', difficulty: 'High', domains: ['SWE', 'Data'], rounds: ['OA', 'Technical x3', 'Culture Fit'] },
];

const toDayKey = (d) => new Date(d).toISOString().slice(0, 10);

// GET /api/tracker/companies
router.get('/companies', protect, (req, res) => {
  res.json({ success: true, companies: COMPANIES });
});

// GET /api/tracker/progress
router.get('/progress', protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const user = await User.findById(userId).select('-password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 111); // 16 weeks (112 days)
    since.setUTCHours(0, 0, 0, 0);

    const [
      submissions,
      acceptedSubmissions,
      interviews,
      avgScoreAgg,
      studyChatsCount,
      pdfDocsCount,
      recentEvents,
      recentSubs,
      recentInterviews,
    ] = await Promise.all([
      Submission.countDocuments({ user: userId }),
      Submission.countDocuments({ user: userId, status: 'accepted' }),
      InterviewSession.countDocuments({ user: userId, status: 'completed' }),
      InterviewSession.aggregate([
        { $match: { user: user._id, status: 'completed', score: { $ne: null } } },
        { $group: { _id: null, avg: { $avg: '$score' } } },
      ]),
      StudyChat.countDocuments({ user: userId }),
      PdfDocument.countDocuments({ user: userId }),
      ActivityEvent.find({ user: userId, createdAt: { $gte: since } }).select('createdAt').lean(),
      Submission.find({ user: userId, createdAt: { $gte: since } }).select('createdAt').lean(),
      InterviewSession.find({ user: userId, createdAt: { $gte: since } }).select('createdAt').lean(),
    ]);

    const solvedRate = submissions > 0 ? Math.round((acceptedSubmissions / submissions) * 100) : 0;
    const avgInterviewScore = Math.round(avgScoreAgg[0]?.avg || 0);
    const resumeScore = user.resumeAnalysis?.overallScore || 0;
    const roadmapWeeks = user.roadmap?.length || 0;

    // Build 112-day activity heatmap
    const countsByDay = new Map();
    for (const item of [...recentEvents, ...recentSubs, ...recentInterviews]) {
      if (!item?.createdAt) continue;
      const key = toDayKey(item.createdAt);
      countsByDay.set(key, (countsByDay.get(key) || 0) + 1);
    }

    const heatmap = [];
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    for (let i = 111; i >= 0; i--) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - i);
      const key = toDayKey(d);
      heatmap.push({ date: key, count: countsByDay.get(key) || 0 });
    }

    // Skill radar metrics (0-100)
    const consistencyScore = Math.min(100, Math.round(((user.streak || 0) / 14) * 100));
    const studyScore = Math.min(100, studyChatsCount * 15 + pdfDocsCount * 20);
    const skillsRadar = [
      { skill: 'Resume', score: resumeScore },
      { skill: 'Coding', score: solvedRate },
      { skill: 'Interviews', score: avgInterviewScore },
      { skill: 'Study AI', score: Math.min(100, studyChatsCount * 20) },
      { skill: 'Notes/PDF', score: Math.min(100, pdfDocsCount * 25) },
      { skill: 'Consistency', score: consistencyScore },
    ];

    // Dynamic "What to do next" recommendations
    const nextSteps = [];
    if (!user.targetRole) {
      nextSteps.push({
        id: 'set-role',
        title: 'Set your target role',
        description: 'Personalize AI interviews, roadmap, and resume feedback.',
        href: '#target-role',
        priority: 'high',
        actionLabel: 'Set role',
      });
    }
    if (!user.resumeAnalysis) {
      nextSteps.push({
        id: 'analyze-resume',
        title: 'Analyze your resume',
        description: 'Upload your PDF to get an ATS score and skill-gap insights.',
        href: '/dashboard/resume',
        priority: 'high',
        actionLabel: 'Analyze',
      });
    } else if (resumeScore < 75) {
      nextSteps.push({
        id: 'improve-resume',
        title: `Boost your resume score (${resumeScore}%)`,
        description: 'Address missing keywords and high-priority ATS suggestions.',
        href: '/dashboard/resume',
        priority: 'medium',
        actionLabel: 'Improve',
      });
    }
    if (interviews === 0) {
      nextSteps.push({
        id: 'first-interview',
        title: 'Complete your first mock interview',
        description: 'Practice answering role-specific questions with AI feedback.',
        href: '/dashboard/interview',
        priority: 'high',
        actionLabel: 'Start',
      });
    }
    if (acceptedSubmissions < 3) {
      nextSteps.push({
        id: 'solve-coding',
        title: 'Solve a coding challenge',
        description: 'Build momentum in the Coding Arena and earn points.',
        href: '/dashboard/coding',
        priority: 'medium',
        actionLabel: 'Practice',
      });
    }
    if (studyChatsCount === 0) {
      nextSteps.push({
        id: 'try-assistant',
        title: 'Ask the AI Study Assistant',
        description: 'Try step-by-step explanations or scan a handwritten question.',
        href: '/dashboard/assistant',
        priority: 'low',
        actionLabel: 'Explore',
      });
    }
    if (pdfDocsCount === 0) {
      nextSteps.push({
        id: 'try-pdf',
        title: 'Summarize lecture notes',
        description: 'Upload a PDF to generate summaries, flashcards, and quizzes.',
        href: '/dashboard/pdf-summarizer',
        priority: 'low',
        actionLabel: 'Upload',
      });
    }
    if (roadmapWeeks === 0) {
      nextSteps.push({
        id: 'build-roadmap',
        title: 'Generate your study roadmap',
        description: 'Create a structured week-by-week placement preparation plan.',
        href: '/dashboard/roadmap',
        priority: 'medium',
        actionLabel: 'Generate',
      });
    }

    res.json({
      success: true,
      progress: {
        resumeAnalyzed: Boolean(user.resumeAnalysis),
        resumeScore,
        totalSubmissions: submissions,
        acceptedSubmissions,
        solvedRate,
        interviewsCompleted: interviews,
        avgInterviewScore,
        studyChatsCount,
        pdfDocsCount,
        studyScore,
        points: user.points || 0,
        streak: user.streak || 0,
        placementStatus: user.placementStatus,
        roadmapProgress: roadmapWeeks,
        activeDaysLast16Weeks: Array.from(countsByDay.values()).filter((v) => v > 0).length,
      },
      heatmap,
      skillsRadar,
      nextSteps: nextSteps.slice(0, 4),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/tracker/activity — unified real recent activity
router.get('/activity', protect, async (req, res) => {
  try {
    const userId = req.user._id;
    const [events, submissions, interviews] = await Promise.all([
      ActivityEvent.find({ user: userId }).sort({ createdAt: -1 }).limit(15).lean(),
      Submission.find({ user: userId }).sort({ createdAt: -1 }).limit(10).lean(),
      InterviewSession.find({ user: userId }).sort({ createdAt: -1 }).limit(10).lean(),
    ]);

    const items = [
      ...events.map((e) => ({
        id: `evt-${e._id}`,
        type: e.type,
        title: e.title,
        status: e.status || 'completed',
        score: e.score,
        points: e.points || 0,
        date: e.createdAt,
      })),
      ...submissions.map((s) => ({
        id: `sub-${s._id}`,
        type: 'coding',
        title: s.problem,
        status: s.status,
        score: s.score,
        points: s.status === 'accepted' ? s.score || 0 : 0,
        date: s.createdAt,
      })),
      ...interviews.map((i) => ({
        id: `int-${i._id}`,
        type: 'interview',
        title: `Mock Interview: ${i.targetRole}`,
        status: i.status,
        score: i.score,
        points: 0,
        date: i.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 12);

    res.json({ success: true, activity: items });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/tracker/status
router.put('/status', protect, async (req, res) => {
  try {
    const allowed = ['not_started', 'preparing', 'applied', 'interviewing', 'placed'];
    const { placementStatus } = req.body;
    if (!allowed.includes(placementStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid placement status' });
    }
    await User.findByIdAndUpdate(req.user._id, { placementStatus });
    res.json({ success: true, message: 'Status updated' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ── Tasks CRUD ──
router.get('/tasks', protect, async (req, res) => {
  try {
    const tasks = await TrackerTask.find({ user: req.user._id }).sort({ completed: 1, dueDate: 1, createdAt: -1 }).lean();
    res.json({ success: true, tasks });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/tasks', protect, async (req, res) => {
  try {
    const { title, category = 'General', priority = 'medium', dueDate } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Task title is required.' });
    }
    const task = await TrackerTask.create({
      user: req.user._id,
      title: String(title).trim().slice(0, 180),
      category,
      priority,
      dueDate: dueDate ? new Date(dueDate) : null,
    });
    res.status(201).json({ success: true, task });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.patch('/tasks/:id', protect, async (req, res) => {
  try {
    const task = await TrackerTask.findOne({ _id: req.params.id, user: req.user._id });
    if (!task) return res.status(404).json({ success: false, message: 'Task not found.' });
    const wasCompleted = task.completed;
    if (req.body.completed !== undefined) {
      task.completed = Boolean(req.body.completed);
      task.completedAt = task.completed ? new Date() : null;
    }
    if (req.body.title !== undefined) task.title = String(req.body.title).trim().slice(0, 180);
    await task.save();

    let pointsAwarded = 0;
    if (!wasCompleted && task.completed) {
      pointsAwarded = 5;
      try {
        const { recordActivity } = require('../services/activity');
        await recordActivity({
          userId: req.user._id,
          type: 'tracker',
          action: 'task_completed',
          title: `Task done: ${task.title}`,
          points: pointsAwarded,
        });
      } catch {}
    }
    res.json({ success: true, task, pointsAwarded });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/tasks/:id', protect, async (req, res) => {
  try {
    const del = await TrackerTask.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!del) return res.status(404).json({ success: false, message: 'Task not found.' });
    res.json({ success: true, message: 'Task deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ── Goals CRUD ──
router.get('/goals', protect, async (req, res) => {
  try {
    const goals = await TrackerGoal.find({ user: req.user._id }).sort({ completed: 1, createdAt: -1 }).lean();
    res.json({ success: true, goals });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/goals', protect, async (req, res) => {
  try {
    const { title, targetValue = 10, unit = 'items', targetDate } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Goal title is required.' });
    }
    const goal = await TrackerGoal.create({
      user: req.user._id,
      title: String(title).trim().slice(0, 160),
      targetValue: Math.max(1, Number(targetValue) || 1),
      currentValue: 0,
      unit: String(unit || 'items').slice(0, 30),
      targetDate: targetDate ? new Date(targetDate) : null,
    });
    res.status(201).json({ success: true, goal });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.patch('/goals/:id', protect, async (req, res) => {
  try {
    const goal = await TrackerGoal.findOne({ _id: req.params.id, user: req.user._id });
    if (!goal) return res.status(404).json({ success: false, message: 'Goal not found.' });
    const wasCompleted = goal.completed;
    if (req.body.currentValue !== undefined) {
      goal.currentValue = Math.max(0, Math.min(goal.targetValue, Number(req.body.currentValue) || 0));
      goal.completed = goal.currentValue >= goal.targetValue;
    }
    await goal.save();

    let pointsAwarded = 0;
    if (!wasCompleted && goal.completed) {
      pointsAwarded = 15;
      try {
        const { recordActivity } = require('../services/activity');
        await recordActivity({
          userId: req.user._id,
          type: 'goal',
          action: 'goal_completed',
          title: `Goal achieved: ${goal.title}`,
          points: pointsAwarded,
        });
      } catch {}
    }
    res.json({ success: true, goal, pointsAwarded });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/goals/:id', protect, async (req, res) => {
  try {
    await TrackerGoal.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ── Study Timer Log & Weekly Report ──
router.post('/timer', protect, async (req, res) => {
  try {
    const { topic = 'Focused Study', durationMinutes } = req.body || {};
    const mins = Math.min(600, Math.max(1, Math.round(Number(durationMinutes) || 0)));
    if (!mins) return res.status(400).json({ success: false, message: 'Valid durationMinutes required.' });

    const session = await StudySession.create({
      user: req.user._id,
      topic: String(topic || 'Focused Study').trim().slice(0, 120),
      durationMinutes: mins,
      date: new Date(),
    });

    const pointsAwarded = Math.min(30, Math.max(2, Math.round(mins / 5)));
    try {
      const { recordActivity } = require('../services/activity');
      await recordActivity({
        userId: req.user._id,
        type: 'tracker',
        action: 'study_session_logged',
        title: `Studied ${mins}m: ${session.topic}`,
        points: pointsAwarded,
        metadata: { durationMinutes: mins },
      });
    } catch {}

    res.status(201).json({ success: true, session, pointsAwarded });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/weekly-report', protect, async (req, res) => {
  try {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 6);
    since.setUTCHours(0, 0, 0, 0);

    const [sessions, events, tasksCompleted] = await Promise.all([
      StudySession.find({ user: req.user._id, date: { $gte: since } }).lean(),
      ActivityEvent.find({ user: req.user._id, createdAt: { $gte: since } }).lean(),
      TrackerTask.countDocuments({ user: req.user._id, completed: true, completedAt: { $gte: since } }),
    ]);

    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = toDayKey(d);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const minutes = sessions
        .filter((s) => toDayKey(s.date) === key)
        .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
      const points = events
        .filter((e) => toDayKey(e.createdAt) === key)
        .reduce((sum, e) => sum + (e.points || 0), 0);
      const activities = events.filter((e) => toDayKey(e.createdAt) === key).length;
      days.push({ date: key, day: label, minutes, points, activities });
    }

    res.json({
      success: true,
      report: {
        totalMinutes: days.reduce((s, d) => s + d.minutes, 0),
        totalPoints: days.reduce((s, d) => s + d.points, 0),
        totalActivities: days.reduce((s, d) => s + d.activities, 0),
        tasksCompleted,
        days,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
