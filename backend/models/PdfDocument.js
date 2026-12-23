const mongoose = require('mongoose');

const pdfChunkSchema = new mongoose.Schema({
  index: { type: Number, required: true },
  startPage: { type: Number, required: true },
  endPage: { type: Number, required: true },
  text: { type: String, required: true },
}, { _id: false });

const pdfQaSchema = new mongoose.Schema({
  question: { type: String, required: true },
  answer: { type: String, required: true },
  pages: [{ type: Number }],
  createdAt: { type: Date, default: Date.now },
});

const flashcardSchema = new mongoose.Schema({
  front: { type: String, required: true },
  back: { type: String, required: true },
  page: { type: Number, default: null },
}, { _id: false });

const mcqSchema = new mongoose.Schema({
  question: { type: String, required: true },
  options: [{ type: String }],
  correctIndex: { type: Number, required: true },
  explanation: { type: String, default: '' },
  page: { type: Number, default: null },
}, { _id: false });

const pdfDocumentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  fileName: { type: String, required: true },
  fileSize: { type: Number, default: 0 },
  blobUrl: { type: String, default: '' },
  pageCount: { type: Number, default: 1 },
  ocrUsed: { type: Boolean, default: false },
  chunkCount: { type: Number, default: 0 },
  chunks: [pdfChunkSchema],
  summary: {
    short: { type: String, default: '' },
    detailed: { type: String, default: '' },
    bullets: [{ type: String }],
    keyTerms: [{
      term: { type: String, required: true },
      definition: { type: String, required: true },
      page: { type: Number, default: null },
    }],
  },
  flashcards: [flashcardSchema],
  quiz: [mcqSchema],
  qaHistory: [pdfQaSchema],
}, { timestamps: true });

pdfDocumentSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('PdfDocument', pdfDocumentSchema);
