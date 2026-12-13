import mongoose from 'mongoose';
const { Schema } = mongoose;

const DAY_ENUM = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

// Expose `id` instead of `_id`/`__v` in every JSON response.
const cleanJson = (schema) => {
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => { ret.id = String(ret._id); delete ret._id; return ret; },
  });
};
const make = (name, def) => {
  const s = new Schema(def, { timestamps: true });
  cleanJson(s);
  return mongoose.model(name, s);
};

export const User = make('User', {
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['coordinator', 'teacher', 'student'], required: true },
  teacher: { type: Schema.Types.ObjectId, ref: 'Teacher', default: null },
  section: { type: Schema.Types.ObjectId, ref: 'Section', default: null },
});

export const Teacher = make('Teacher', {
  name: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true, default: '' },
  // One full weekly day off: the generator never schedules this teacher on that day.
  dayOff: { type: String, enum: [...DAY_ENUM, null], default: null },
  // Finer-grained unavailability: [{ day: 'Monday', period: 2 }]
  unavailable: [{ _id: false, day: { type: String, enum: DAY_ENUM }, period: { type: Number, min: 0 } }],
});

export const Course = make('Course', {
  code: { type: String, required: true, unique: true, trim: true, uppercase: true },
  title: { type: String, required: true, trim: true },
  // Theory: weekly hours = credit hours. Lab: always one 3-hour consecutive session.
  creditHours: { type: Number, required: true, min: 1, max: 3 },
  isLab: { type: Boolean, default: false },
  teacher: { type: Schema.Types.ObjectId, ref: 'Teacher', default: null },
});

export const Section = make('Section', {
  name: { type: String, required: true, unique: true, trim: true },
  semester: { type: Number, min: 1, max: 8, default: 1 },
  size: { type: Number, required: true, min: 1, max: 500 },
  offDays: [{ type: String, enum: DAY_ENUM }],
});

export const Room = make('Room', {
  roomNumber: { type: String, required: true, unique: true, trim: true },
  type: { type: String, enum: ['Lecture', 'Lab'], required: true },
  capacity: { type: Number, required: true, min: 1, max: 1000 },
});

export const Assignment = make('Assignment', {
  section: { type: Schema.Types.ObjectId, ref: 'Section', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  teacher: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true },
});

export const Settings = make('Settings', {
  key: { type: String, default: 'main', unique: true },
  periods: [{
    _id: false,
    label: String,
    start: String,
    end: String,
    isBreak: { type: Boolean, default: false },
  }],
  maxTeacherHoursPerDay: { type: Number, default: 5, min: 1, max: 9 },
  maxSectionHoursPerDay: { type: Number, default: 6, min: 1, max: 9 },
  searchLimitNodes: { type: Number, default: 20000, min: 100, max: 1000000 },
  searchLimitSeconds: { type: Number, default: 10, min: 1, max: 60 },
});

const entrySchema = new Schema({
  assignment: { type: Schema.Types.ObjectId, ref: 'Assignment' },
  section: { type: Schema.Types.ObjectId, ref: 'Section' },
  course: { type: Schema.Types.ObjectId, ref: 'Course' },
  teacher: { type: Schema.Types.ObjectId, ref: 'Teacher' },
  room: { type: Schema.Types.ObjectId, ref: 'Room' },
  day: { type: String, enum: DAY_ENUM, required: true },
  start: { type: Number, required: true },
  length: { type: Number, required: true },
  isLab: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  // Denormalised labels so a published version keeps reading correctly after master data changes.
  sectionName: String, courseCode: String, courseTitle: String, teacherName: String, roomNumber: String,
});
cleanJson(entrySchema);

export const Timetable = make('Timetable', {
  version: { type: Number, required: true, unique: true },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
  complete: { type: Boolean, default: false },
  entries: [entrySchema],
  unallocated: [{
    _id: false,
    assignment: String, section: String, course: String, teacher: String, length: Number, reason: String,
    sectionName: String, courseCode: String, courseTitle: String, teacherName: String,
  }],
  generation: {
    outcome: String, message: String, nodes: Number, ms: Number, seed: Number, sections: [String],
  },
  snapshot: { periods: [{ _id: false, label: String, start: String, end: String, isBreak: Boolean }] },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  publishedAt: Date,
  archivedAt: Date,
});
