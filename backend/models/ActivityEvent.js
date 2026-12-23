const mongoose = require('mongoose');

const activityEventSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: {
    type: String,
    enum: ['resume', 'interview', 'coding', 'assistant', 'pdf', 'roadmap', 'tracker', 'goal'],
    required: true,
    index: true,
  },
  action: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true },
  status: { type: String, default: 'completed' },
  score: { type: Number, default: null },
  points: { type: Number, default: 0 },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

activityEventSchema.index({ user: 1, createdAt: -1 });
activityEventSchema.index({ createdAt: -1, type: 1 });

module.exports = mongoose.model('ActivityEvent', activityEventSchema);
