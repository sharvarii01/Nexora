const mongoose = require('mongoose');

const resumeVersionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  versionNumber: { type: Number, default: 1 },
  fileName: { type: String, required: true },
  fileType: { type: String, enum: ['pdf', 'docx'], default: 'pdf' },
  fileSize: { type: Number, default: 0 },
  blobUrl: { type: String, default: '' },
  targetRole: { type: String, default: 'Software Engineer' },
  jobDescriptionSnippet: { type: String, default: '' },
  hasJobDescription: { type: Boolean, default: false },
  overallScore: { type: Number, default: 0 },
  atsScore: { type: Number, default: 0 },
  jdMatchScore: { type: Number, default: null },
  analysis: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true });

resumeVersionSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('ResumeVersion', resumeVersionSchema);
