import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DAYS } from '../constants.js';

const cellText = (e, mode) => {
  const second = mode === 'teacher' ? `${e.sectionName} / ${e.roomNumber}` : mode === 'room' ? `${e.sectionName} / ${e.teacherName}` : `${e.teacherName} / ${e.roomNumber}`;
  return `${e.courseCode}${e.isLab ? ' (Lab)' : ''}\n${e.courseTitle ?? ''}\n${second}`;
};

export function exportPdf({ title, subtitle, periods, entries, mode, filename }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.text(title, 14, 14);
  doc.setFontSize(9);
  doc.text(subtitle, 14, 20);
  const body = periods.map((p, i) => [
    p.isBreak ? 'Break' : p.label,
    ...DAYS.map((d) => {
      if (p.isBreak) return '';
      const starts = entries.filter((e) => e.day === d && e.start === i);
      const cont = entries.filter((e) => e.day === d && i > e.start && i < e.start + e.length);
      return [...starts.map((e) => cellText(e, mode)), ...cont.map((e) => `${e.courseCode} (cont.)`)].join('\n\n');
    }),
  ]);
  autoTable(doc, {
    startY: 24,
    head: [['Time', ...DAYS]],
    body,
    styles: { fontSize: 7.5, cellPadding: 1.8, valign: 'top', lineColor: [217, 212, 159], lineWidth: 0.1 },
    headStyles: { fillColor: [161, 105, 40], textColor: 255 },
    columnStyles: { 0: { cellWidth: 30, fillColor: [237, 234, 194] } },
    alternateRowStyles: { fillColor: [246, 244, 220] },
  });
  doc.save(filename);
}

export function exportCsv({ entries, periods, filename }) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Section', 'Course code', 'Course', 'Teacher', 'Room', 'Day', 'From', 'To', 'Hours']];
  for (const e of [...entries].sort((a, b) => `${a.sectionName}${DAYS.indexOf(a.day)}${String(a.start).padStart(2, '0')}`.localeCompare(`${b.sectionName}${DAYS.indexOf(b.day)}${String(b.start).padStart(2, '0')}`))) {
    rows.push([e.sectionName, e.courseCode, e.courseTitle, e.teacherName, e.roomNumber, e.day, periods[e.start]?.start, periods[e.start + e.length - 1]?.end, e.length]);
  }
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
