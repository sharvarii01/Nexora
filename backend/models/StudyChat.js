const mongoose = require('mongoose');

const studyMessageSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'model'], required: true },
  content: { type: String, required: true },
  mode: {
    type: String,
    enum: ['simple', 'step_by_step', 'hint', 'quiz'],
    default: 'step_by_step',
  },
  imageUrl: { type: String, default: '' },
  extractedText: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

const studyChatSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, default: 'New Study Chat', trim: true, maxlength: 120 },
  subject: {
    type: String,
    enum: ['DSA', 'DBMS', 'OS', 'CN', 'OOP', 'Maths', 'Aptitude', 'General'],
    default: 'General',
  },
  mode: {
    type: String,
    enum: ['simple', 'step_by_step', 'hint', 'quiz'],
    default: 'step_by_step',
  },
  messages: [studyMessageSchema],
  lastMessageAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

studyChatSchema.index({ user: 1, lastMessageAt: -1 });

module.exports = mongoose.model('StudyChat', studyChatSchema);
