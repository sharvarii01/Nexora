const mongoose = require('mongoose');

const roadmapWeekSchema = new mongoose.Schema({
  week: { type: Number, required: true },
  theme: { type: String, required: true },
  startDate: { type: Date, default: null },
  endDate: { type: Date, default: null },
  goals: [{ type: String }],
  topics: [{ type: String }],
  resources: [{
    title: { type: String },
    type: { type: String, default: 'practice' },
    url: { type: String, default: '' },
  }],
  tasks: [{
    id: { type: String, required: true },
    title: { type: String, required: true },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
  }],
  estimatedHours: { type: Number, default: 8 },
}, { _id: false });

const roadmapPlanSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  title: { type: String, default: 'My Placement Roadmap' },
  summary: { type: String, default: '' },
  targetRole: { type: String, default: 'Software Engineer' },
  targetCompany: { type: String, default: '' },
  deadline: { type: Date, default: null },
  weeklyHours: { type: Number, default: 10 },
  weakAreas: [{ type: String }],
  skillGaps: [{ type: String }],
  keyFocusAreas: [{ type: String }],
  milestones: [{
    week: { type: Number },
    title: { type: String },
    description: { type: String },
    completed: { type: Boolean, default: false },
  }],
  weeks: [roadmapWeekSchema],
  replannedCount: { type: Number, default: 0 },
  lastReplannedAt: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('RoadmapPlan', roadmapPlanSchema);
