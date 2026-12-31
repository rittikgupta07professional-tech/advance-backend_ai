
import { Router } from 'express';
import {
  lastSchoolDays,
  schoolDay,
  TERM,
  TERM_DAYS,
  weekday,
} from '../dates.js';

import { allow } from '../middleware/auth.js';

import {
  Class,
  Lesson,
  Register,
  Report,
  SUBJECTS,
  User,
} from '../models/index.js';

import { summaries } from '../services/insights.js';

export const router = Router();

const mean = (list) =>
  list.length
    ? Math.round(
        list.reduce((a, b) => a + b, 0) / list.length
      )
    : null;

const count = (registers, status) =>
  registers
    .flatMap((r) => r.marks)
    .filter((m) => m.status === status).length;


// Everything the principal's dashboard needs, in one request.
router.get('/', allow('admin'), async (req, res) => {
  const day = schoolDay();
  const days = lastSchoolDays(TERM_DAYS, day);

  const [
    classes,
    lessons,
    registers,
    students,
    teachers,
    approved,
  ] = await Promise.all([
    Class.find().sort('name').lean(),

    Lesson.find({ day: weekday(day) })
      .populate('teacher', 'name portrait')
      .lean(),

    Register.find({ day: { $gte: days[0] } })
      .select('class day marks.status')
      .lean(),

    User.find({ role: 'student' })
      .populate('class', 'name')
      .sort('name')
      .lean(),

    User.countDocuments({ role: 'teacher' }),

    Report.countDocuments({
      term: TERM,
      status: 'approved',
    }),
  ]);

  const todays = registers.filter((r) => r.day === day);

  const about = await summaries(students);

  const subjects = SUBJECTS.map((subject) => ({
    subject,

    average: mean(
      students
        .map((s) =>
          about
            .get(String(s._id))
            .subjects.find((x) => x.subject === subject)
            ?.average
        )
        .filter((v) => v !== null)
    ),
  })).filter((s) => s.average !== null);

  const attention = students
    .map((s) => ({
      id: s._id,
      name: s.name,
      portrait: s.portrait,
      class: s.class,
      ...evidence(about.get(String(s._id))),
    }))
    .filter((s) => s.concern)
    .sort(
      (a, b) => b.concern.weight - a.concern.weight
    )
    .slice(0, 5);

  res.json({
    day,
    term: TERM,
    students: students.length,
    teachers,
    approved,
    subjects,
    attention,

    present: count(todays, 'present'),
    late: count(todays, 'late'),
    absent: count(todays, 'absent'),

    classes: classes.map((c) => {
      const mine = students.filter((s) =>
        s.class?._id.equals(c._id)
      );

      return {
        id: c._id,
        name: c.name,

        registered: todays.some((r) =>
          r.class.equals(c._id)
        ),

        students: mine.length,

        faces: mine
          .slice(0, 3)
          .map((s) => s.portrait),

        lessons: lessons
          .filter((l) => l.class.equals(c._id))
          .map((l) => ({
            id: l._id,
            period: l.period,
            subject: l.subject,
            room: l.room,
            teacher: l.teacher?.name,
          })),
      };
    }),

    attendance: days.map((d) => {
      const list = registers.filter((r) => r.day === d);

      const total = list.flatMap((r) => r.marks).length;

      const away = count(list, 'absent');

      return {
        day: d,
        away,
        rate: total
          ? Math.round(((total - away) / total) * 1000) / 10
          : null,
      };
    }),
  });
});


// The teacher's dashboard: how each of their classes
// is doing in their own subject.
router.get('/teacher', allow('teacher'), async (req, res) => {
  const ids = await Lesson.distinct('class', {
    teacher: req.user._id,
  });

  const [classes, students] = await Promise.all([
    Class.find({ _id: { $in: ids } })
      .sort('name')
      .lean(),

    User.find({
      role: 'student',
      class: { $in: ids },
    })
      .populate('class', 'name')
      .sort('seat')
      .lean(),
  ]);

  const about = await summaries(students);

  res.json({
    classes: classes.map((c) => {
      const mine = students.filter((s) =>
        s.class._id.equals(c._id)
      );

      return {
        id: c._id,
        name: c.name,

        faces: mine.map((s) => s.portrait),

        average: mean(
          mine
            .map((s) =>
              about
                .get(String(s._id))
                .subjects.find(
                  (x) => x.subject === req.user.subject
                )
                ?.average
            )
            .filter((v) => v !== null)
        ),
      };
    }),

    attention: students
      .map((s) => ({
        id: s._id,
        name: s.name,
        portrait: s.portrait,
        class: s.class,
        ...evidence(about.get(String(s._id))),
      }))
      .filter((s) => s.concern)
      .sort(
        (a, b) => b.concern.weight - a.concern.weight
      )
      .slice(0, 4),
  });
});


// The main concern, with the numbers behind it.
function evidence({
  concerns: [concern],
  attendance,
  subjects,
}) {
  return {
    concern,

    days: attendance.days
      .slice(-10)
      .map((d) => d.status),

    marks:
      subjects.find(
        (s) => s.subject === concern?.subject
      )?.marks ?? [],
  };
}
