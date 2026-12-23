import { jsPDF } from "jspdf";

export interface PdfExportDoc {
  title: string;
  fileName: string;
  pageCount: number;
  ocrUsed?: boolean;
  summary: {
    short: string;
    detailed: string;
    bullets: string[];
    keyTerms: { term: string; definition: string; page?: number | null }[];
  };
  flashcards?: { front: string; back: string; page?: number | null }[];
  quiz?: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    page?: number | null;
  }[];
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "nexora-summary"
  );
}

export function exportSummaryMarkdown(doc: PdfExportDoc): void {
  const lines: string[] = [
    `# ${doc.title}`,
    "",
    `> Source: \`${doc.fileName}\` • ${doc.pageCount} pages${doc.ocrUsed ? " • OCR applied" : ""}`,
    "",
    "## Short Summary",
    doc.summary.short || "_No short summary available._",
    "",
    "## Detailed Summary",
    doc.summary.detailed || "_No detailed summary available._",
    "",
  ];

  if (doc.summary.bullets?.length) {
    lines.push("## Key Takeaways");
    for (const b of doc.summary.bullets) {
      lines.push(`- ${b}`);
    }
    lines.push("");
  }

  if (doc.summary.keyTerms?.length) {
    lines.push("## Key Terms");
    for (const kt of doc.summary.keyTerms) {
      const pg = kt.page ? ` _(p. ${kt.page})_` : "";
      lines.push(`- **${kt.term}**: ${kt.definition}${pg}`);
    }
    lines.push("");
  }

  if (doc.flashcards?.length) {
    lines.push("## Flashcards");
    doc.flashcards.forEach((f, i) => {
      const pg = f.page ? ` (p. ${f.page})` : "";
      lines.push(`${i + 1}. **Q:** ${f.front}${pg}`);
      lines.push(`   **A:** ${f.back}`);
    });
    lines.push("");
  }

  if (doc.quiz?.length) {
    lines.push("## Practice Quiz");
    doc.quiz.forEach((q, i) => {
      const pg = q.page ? ` (p. ${q.page})` : "";
      lines.push(`${i + 1}. ${q.question}${pg}`);
      q.options.forEach((o, j) => {
        const letter = String.fromCharCode(65 + j);
        lines.push(`   - ${letter}. ${o}`);
      });
      const ans = String.fromCharCode(65 + q.correctIndex);
      lines.push(`   - _Answer: **${ans}** — ${q.explanation}_`);
    });
  }

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugify(doc.title)}-summary.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportSummaryPdf(doc: PdfExportDoc): void {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 46;
  const maxWidth = pageWidth - margin * 2;
  let y = 56;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      y = 52;
    }
  };

  const writeHeading = (text: string) => {
    ensureSpace(34);
    y += 10;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.setTextColor(124, 58, 237);
    pdf.text(text, margin, y);
    y += 8;
    pdf.setDrawColor(221, 214, 254);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 14;
    pdf.setTextColor(15, 23, 42);
  };

  const writeParagraph = (text: string, size = 10.5) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(size);
    const wrapped = pdf.splitTextToSize(text, maxWidth);
    for (const line of wrapped) {
      ensureSpace(16);
      pdf.text(line, margin, y);
      y += size + 4;
    }
    y += 6;
  };

  // Branded header banner
  pdf.setFillColor(124, 58, 237);
  pdf.rect(0, 0, pageWidth, 84, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  const titleLines = pdf.splitTextToSize(doc.title, maxWidth).slice(0, 2);
  pdf.text(titleLines, margin, 36);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.text(
    `Nexora Study Summary  •  ${doc.fileName}  •  ${doc.pageCount} pages${doc.ocrUsed ? " (OCR)" : ""}`,
    margin,
    68
  );

  y = 112;
  pdf.setTextColor(15, 23, 42);

  if (doc.summary.short) {
    writeHeading("Short Summary");
    writeParagraph(doc.summary.short);
  }

  if (doc.summary.detailed) {
    writeHeading("Detailed Summary");
    for (const para of doc.summary.detailed.split(/\n+/)) {
      if (para.trim()) writeParagraph(para.trim());
    }
  }

  if (doc.summary.bullets?.length) {
    writeHeading("Key Takeaways");
    for (const bullet of doc.summary.bullets) {
      writeParagraph(`•  ${bullet}`, 10);
    }
  }

  if (doc.summary.keyTerms?.length) {
    writeHeading("Key Terms");
    for (const kt of doc.summary.keyTerms) {
      const pg = kt.page ? ` (p. ${kt.page})` : "";
      writeParagraph(`${kt.term}${pg}: ${kt.definition}`, 10);
    }
  }

  if (doc.flashcards?.length) {
    writeHeading("Flashcards");
    doc.flashcards.forEach((f, i) => {
      writeParagraph(`Q${i + 1}: ${f.front}`, 10);
      writeParagraph(`A: ${f.back}`, 9.5);
    });
  }

  // Page numbers footer
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Page ${i} of ${totalPages}  •  Generated by Nexora`, margin, pageHeight - 24);
  }

  pdf.save(`${slugify(doc.title)}-summary.pdf`);
}
