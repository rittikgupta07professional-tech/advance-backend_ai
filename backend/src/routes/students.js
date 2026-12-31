import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';

import { check, found, HttpError, id } from '../http.js';
import {
  allow,
  maySee,
  mustTeach,
} from '../middleware/auth.js';

import {
  Class,
  Lesson,
  Register,
  Report,
  Submission,
  User,
} from '../models/index.js';

import { summaries } from '../services/insights.js';

export const router = Router();

const input = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email(),
  class: id,
  guardian: z
    .object({
      name: z.string().max(80),
      phone: z.string().max(30),
    })
    .partial()
    .optional(),
});

const short = (s, summary) => ({
  id: s._id,
  name: s.name,
  email: s.email,
  portrait: s.portrait,
  seat: s.seat,
  class: s.class,
  guardian: s.guardian,
  average: summary.average,
  missing: summary.missing,
  concerns: summary.concerns,
  attendance: {
    ...summary.attendance,
    days: summary.attendance.days.slice(-10),
  },
});

// GET /api/students
// Get students, optionally filtered by class.

router.get(
  '/',
  allow('admin', 'teacher'),
  async (req, res) => {
    const { class: classId } = check(
      z.object({
        class: id.optional(),
      }),
      req.query
    );

    if (classId) {
      await mustTeach(req.user, classId);
    }

    const mine =
      req.user.role === 'teacher' && !classId
        ? {
            $in: await Lesson.distinct('class', {
              teacher: req.user._id,
            }),
          }
        : classId;

    const students = await User.find({
      role: 'student',
      ...(mine && { class: mine }),
    })
      .populate('class', 'name')
      .sort('name');

    const about = await summaries(students);

    res.json(
      students.map((s) =>
        short(s, about.get(String(s._id)))
      )
    );
  }
);

// GET /api/students/:id
// Get an individual student's details.

router.get('/:id', async (req, res) => {
  const student = await found(
    User.findOne({
      _id: req.params.id,
      role: 'student',
    }).populate('class', 'name room'),
    'Student'
  );

  await maySee(req.user, student);

  const summary = (
    await summaries([student])
  ).get(String(student._id));

  res.json({
    ...short(student, summary),
    attendance: summary.attendance,
    subjects: summary.subjects,
    ...(req.user.role === 'student' && {
      concerns: [],
    }),
  });
});

// POST /api/students
// Admin creates a new student.

router.post(
  '/',
  allow('admin'),
  async (req, res) => {
    const data = check(input, req.body);

    await found(
      Class.exists({ _id: data.class }),
      'Class'
    );

    const password = `fernhill-${randomBytes(4).toString('hex')}`;

    const student = await User.create({
      ...data,
      password,
      role: 'student',
      seat: await freeSeat(data.class),
    });

    res.status(201).json({
      id: student._id,
      password,
    }); // shown once, so the office can pass it on
  }
);

// PUT /api/students/:id
// Admin updates student details.

router.put(
  '/:id',
  allow('admin'),
  async (req, res) => {
    const data = check(input, req.body);

    const student = await found(
      User.findOne({
        _id: req.params.id,
        role: 'student',
      }),
      'Student'
    );

    if (String(student.class) !== data.class) {
      await found(
        Class.exists({ _id: data.class }),
        'Class'
      );

      student.seat = await freeSeat(data.class);
    }

    student.set(data);

    await student.save();

    res.json({
      id: student._id,
    });
  }
);

// DELETE /api/students/:id
// Admin deletes a student and related records.

router.delete(
  '/:id',
  allow('admin'),
  async (req, res) => {
    const student = await found(
      User.findOne({
        _id: req.params.id,
        role: 'student',
      }),
      'Student'
    );

    await Promise.all([
      Submission.deleteMany({
        student: student._id,
      }),

      Report.deleteMany({
        student: student._id,
      }),

      Register.updateMany(
        { 'marks.student': student._id },
        {
          $pull: {
            marks: {
              student: student._id,
            },
          },
        }
      ),
    ]);

    await student.deleteOne();

    res.status(204).end();
  }
);

// Find an available seat in a class.

async function freeSeat(classId) {
  const taken = new Set(
    await User.distinct('seat', {
      role: 'student',
      class: classId,
    })
  );

  const seat = Array.from(
    { length: 24 },
    (_, i) => i
  ).find((i) => !taken.has(i));

  if (seat === undefined) {
    throw new HttpError(
      409,
      'This class is full (24 seats)'
    );
  }

  return seat;
}
