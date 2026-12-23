const mongoose = require('mongoose');

const interviewSessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  targetRole: { type: String, required: true },
  targetCompany: { type: String, default: '' },
  companyType: {
    type: String,
    enum: ['Big Tech / FAANG', 'Product Startup', 'Service / Consulting', 'Fintech', 'General'],
    default: 'General',
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'medium',
  },
  type: {
    type: String,
    enum: ['technical', 'behavioral', 'hr', 'system_design', 'mixed'],
    default: 'mixed',
  },
  messages: [{
    role: { type: String, enum: ['user', 'model'], required: true },
    content: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  }],
  score: { type: Number, default: null },
  feedback: { type: String, default: '' },
  duration: { type: Number, default: 0 },
  status: { type: String, enum: ['active', 'completed'], default: 'active' },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: true });

interviewSessionSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('InterviewSession', interviewSessionSchema);
