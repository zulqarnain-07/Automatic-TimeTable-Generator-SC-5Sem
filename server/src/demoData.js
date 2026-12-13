// Demo department used by the seed script and by tests. Plain objects with string ids.
export const demoPeriods = [
  { label: '08:30 - 09:30', start: '08:30', end: '09:30', isBreak: false },
  { label: '09:30 - 10:30', start: '09:30', end: '10:30', isBreak: false },
  { label: '10:30 - 11:30', start: '10:30', end: '11:30', isBreak: false },
  { label: '11:30 - 12:30', start: '11:30', end: '12:30', isBreak: false },
  { label: '12:30 - 13:30 (Break)', start: '12:30', end: '13:30', isBreak: true },
  { label: '13:30 - 14:30', start: '13:30', end: '14:30', isBreak: false },
  { label: '14:30 - 15:30', start: '14:30', end: '15:30', isBreak: false },
  { label: '15:30 - 16:30', start: '15:30', end: '16:30', isBreak: false },
  { label: '16:30 - 17:30', start: '16:30', end: '17:30', isBreak: false },
];

export const demoTeachers = [
  { key: 't1', name: 'Dr. Ayesha Khan', email: 'ayesha.khan@bahria.edu.pk', dayOff: 'Friday' },
  { key: 't2', name: 'Engr. Muhammad Nauman', email: 'nauman@bahria.edu.pk', dayOff: 'Monday' },
  { key: 't3', name: 'Engr. Wajiha Arif', email: 'wajiha.arif@bahria.edu.pk', dayOff: 'Wednesday' },
  { key: 't4', name: 'Dr. Imran Siddiqui', email: 'imran.siddiqui@bahria.edu.pk', dayOff: 'Thursday' },
  { key: 't5', name: 'Ms. Sana Rizvi', email: 'sana.rizvi@bahria.edu.pk', dayOff: null },
  { key: 't6', name: 'Mr. Bilal Ahmed', email: 'bilal.ahmed@bahria.edu.pk', dayOff: 'Tuesday' },
];

export const demoCourses = [
  { key: 'c1', code: 'SE-301', title: 'Software Construction', creditHours: 3, isLab: false, teacher: 't1' },
  { key: 'c2', code: 'SEL-311', title: 'Software Construction Lab', creditHours: 1, isLab: true, teacher: 't2' },
  { key: 'c3', code: 'CS-320', title: 'Operating Systems', creditHours: 3, isLab: false, teacher: 't3' },
  { key: 'c4', code: 'CS-321', title: 'Operating Systems Lab', creditHours: 1, isLab: true, teacher: 't3' },
  { key: 'c5', code: 'CS-330', title: 'Database Systems', creditHours: 3, isLab: false, teacher: 't4' },
  { key: 'c6', code: 'HU-340', title: 'Technical Writing', creditHours: 2, isLab: false, teacher: 't5' },
  { key: 'c7', code: 'SE-350', title: 'Software Quality Assurance', creditHours: 2, isLab: false, teacher: 't6' },
  { key: 'c8', code: 'SE-360', title: 'Seminar', creditHours: 1, isLab: false, teacher: 't5' },
];

export const demoRooms = [
  { roomNumber: 'A-101', type: 'Lecture', capacity: 60 },
  { roomNumber: 'A-102', type: 'Lecture', capacity: 50 },
  { roomNumber: 'A-103', type: 'Lecture', capacity: 50 },
  { roomNumber: 'B-201', type: 'Lecture', capacity: 45 },
  { roomNumber: 'LAB-1', type: 'Lab', capacity: 50 },
  { roomNumber: 'LAB-2', type: 'Lab', capacity: 50 },
];

export const demoSections = [
  { key: 's1', name: 'BSE-5A', semester: 5, size: 45, offDays: [] },
  { key: 's2', name: 'BSE-5B', semester: 5, size: 42, offDays: [] },
  { key: 's3', name: 'BSE-5C', semester: 5, size: 38, offDays: ['Saturday'].filter(() => false) },
];

// Every section takes every course; the SQA course is taught by t6 in 5A/5B and by t2 in 5C.
export const demoAssignments = demoSections.flatMap((s) =>
  demoCourses.map((c) => ({ section: s.key, course: c.key, teacher: c.key === 'c7' && s.key === 's3' ? 't2' : c.teacher })),
);
