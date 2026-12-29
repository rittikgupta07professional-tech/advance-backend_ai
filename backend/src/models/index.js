import bcrypt from "bcryptjs";
import mongoose, { Schema, model } from "mongoose";

//helper function

const ref = (to, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: to,
  required,
});
const text = (max = 200) => ({ type: String, trim: true, maxlength: max });
export const SUBJECTS = [
  "Maths",
  "Science",
  "English",
  "History",
  "Geography",
  "Art",
  "PE",
];

const user = new Schema(
  {
    name: { ...text(80), required: true },
    email: { ...text(120), required: true, unique: true, lowercase: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ["admin", "teacher", "student"] },
    portrait: { type: Number, default: () => Math.floor(Math.random() * 500) },
    subject: { type: String, enum: SUBJECTS },
    class: { ...ref("Class", false), index: false },
    seat: { type: Number, min: 0, max: 23 },
    guardian: { name: text(30), phone: text(30) },
  },
  { timestamps: true },
);

user.pre("save", async function () {
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, 10);
});

user.methods.checkPassword = function (password) {
  return bcrypt.compare(password, this.password);
};

export const User = model('User', user);

export const Class = model('Class', new Schema({
    name: {...text(20), required: true, unique: true},
    room: text(30),
    homeroom: ref("User", false),
},{timestamps: true}));

const lesson = new Schema({
  class: ref("Class"),
  teacher: ref("User"),
  subject: {
    type: String,
    enum: SUBJECTS,
    required: true,
  },
  room: {
    ...text(30),
    required: true,
  },
  day: {
    type: Number,
    min: 1,
    max: 5,
    required: true,
  },
  period: {
    type: Number,
    min: 1,
    max: 6,
    required: true,
  },
});

// Prevent timetable clashes
lesson.index(
  { class: 1, day: 1, period: 1 },
  { unique: true }
);

lesson.index(
  { teacher: 1, day: 1, period: 1 },
  { unique: true }
);

lesson.index(
  { room: 1, day: 1, period: 1 },
  { unique: true }
);

export const Lesson = model("Lesson", lesson);

const register = new Schema(
    {
        class: ref("Class"),
        day: {type: String, required: true},
        takenBy: ref("User"),
        marks: [
            {
                _id: false,
                student: ref("User"),
                status: {type: String, enum: ['present', 'absent', 'late'], required: true},
            }
        ]

    }, 
    {timestamps: true},
);

register.index({class: 1, day: 1}, {unique: true});
register.index({'marks.student': 1, day: 1});
export const Register = model("Register", register);


const assignment = new Schema({
    class: ref("Class"),
    teacher: ref("User"),
    subject: {type: String, enum: SUBJECTS, required: true},
    title: {...text(120), required: true},
    details: text(2000),
    due: {type: String, required: true},
    outOf: {type: Number, default: 100, min: 0, max: 100},
}, {timestamps: true})

assignment.index({class: 1, due: -1});
export const Assignment = model("Assignment", assignment);

const submission = new Schema({
    assignment: ref("Assignment"),
    student: ref("User"),
    answer: text(5000),
    handedInAt: Date,
    score: {type: Number, min: 0},
    feedback: text(500),
}, {timestamps: true});

submission.index({assignment: 1, student: 1}, {unique: true});
submission.index({student: 1});
export const Submission = model("Submission", submission);

const report = new Schema({
    student: ref("User"),
    term: {type: String, required: true},
    comment: [{_id: false, from: text(40), text: text(800)}],
    status: {type: String, enum: ["draft", "approved"], default: "draft"},
    approvedBy: ref("User", false),
    approvedAt: Date,
}, {timestamps: true});

report.index({student: 1, term: 1}, {unique: true});
export const Report = model("Report", report);

export const Notice = model('Notice', new Schema({
    title: {...text(120), required: true},
    body: {...text(2000), required: true},
    audience: {type: String, enum: ["everyone", "teachers", "class"], default: "everyone"},
    class: ref("Class", false),
    author: ref("User"),
},{timestamps: true}));

export const Event = model('Event', new Schema({
    title: {...text(80), required: true},
    day: {type: String, required: true, index: true},
    time: text(20),
    kind: {type: String, enum: ["event", "exam", "holiday"], default: "event"},
},{timestamps: true}));