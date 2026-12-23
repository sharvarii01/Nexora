const mongoose = require('mongoose');

const trackerTaskSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  category: {
    type: String,
    enum: ['DSA', 'System Design', 'CS Core', 'Resume', 'Interview', 'Aptitude', 'General'],
    default: 'General',
  },
  priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  dueDate: { type: Date, default: null },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

trackerTaskSchema.index({ user: 1, completed: 1, dueDate: 1 });

const trackerGoalSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  targetValue: { type: Number, required: true, min: 1 },
  currentValue: { type: Number, default: 0, min: 0 },
  unit: { type: String, default: 'tasks', trim: true, maxlength: 30 },
  targetDate: { type: Date, default: null },
  completed: { type: Boolean, default: false },
}, { timestamps: true });

const studySessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  topic: { type: String, default: 'Focused Study', trim: true, maxlength: 120 },
  durationMinutes: { type: Number, required: true, min: 1, max: 600 },
  date: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

const TrackerTask = mongoose.models.TrackerTask || mongoose.model('TrackerTask', trackerTaskSchema);
const TrackerGoal = mongoose.models.TrackerGoal || mongoose.model('TrackerGoal', trackerGoalSchema);
const StudySession = mongoose.models.StudySession || mongoose.model('StudySession', studySessionSchema);

module.exports = { TrackerTask, TrackerGoal, StudySession };
