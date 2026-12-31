import { Router } from 'express';
import { z } from 'zod';
import { lastSchoolDays, schoolDay, weekday } from '../dates.js';
import { check, date, found, HttpError, id } from '../http.js';
import { allow, mustTeach } from '../middleware/auth.js';
import { Class, Register, User } from '../models/index.js';

export const router = Router();

router.use(allow('admin', 'teacher'));

router.get('/:classId', async (req, res) => {
  await mustTeach(req.user, req.params.classId);

  const day = schoolDay()(
    check(z.object({ day: date.optional() }), req.query)
  );

  const before = lastSchoolDays(6, day).slice(0, 5);

  const [group, students, register, week] = await Promise.all([
    found(Class.findById(req.params.classId).lean(), 'Class'),

    User.find({
      role: 'student',
      class: req.params.classId
    }).sort('seat').lean(),

    Register.findOne({
      class: req.params.classId,
      day
    }).populate('takenBy', 'name').lean(),

    Register.find({
      class: req.params.classId,
      day: { $in: before }
    })
      .sort('day')
      .lean()
  ]);

  const registerOn = (d) => week.find((r) => r.day === d);

  const statusIn = (r, s) =>
    r?.marks.find((m) => m.student.equals(s._id))?.status ?? null;

  res.json({
    class: {
      id: group._id,
      name: group.name,
      room: group.room
    },

    day,

    today: day === schoolDay(),

    savedBy: register?.takenBy?.name ?? null,

    savedAt: register?.updatedAt ?? null,

    students: students.map((s) => ({
      id: s._id,
      name: s.name,
      portrait: s.portrait,
      seat: s.seat,

      status: statusIn(register, s),

      week: before.map((d) => statusIn(registerOn(d), s))
    }))
  });
});

router.put('/:classId', async (req, res) => {
  await mustTeach(req.user, req.params.classId);

  const { day, marks } = check(
    z.object({
      day: date,

      marks: z
        .array(
          z.object({
            student: id,
            status: z.enum(['present', 'late', 'absent'])
          })
        )
        .min(1)
        .max(40)
    }),
    req.body
  );

  if (day > schoolDay()) {
    throw new HttpError(400, "You can't take attendance for a future day");
  }

  if ([0, 6].includes(weekday(day))) {
    throw new HttpError(400, 'There is no school on that day');
  }

  // Every student exactly once, and nobody from another class
  const inClass = new Set(
    (await User.distinct('_id', {
      role: 'student',
      class: req.params.classId
    })).map(String)
  );

  const sent = new Set(marks.map((m) => m.student));

  if (
    sent.size !== marks.length ||
    sent.size !== inClass.size ||
    [...sent].some((s) => !inClass.has(s))
  ) {
    throw new HttpError(400, 'Mark every student in the class once');
  }

  await Register.findOneAndUpdate(
    {
      class: req.params.classId,
      day
    },
    {
      marks,
      takenBy: req.user._id
    },
    {
      upsert: true,
      runValidators: true
    }
  );

  res.status(204).end();
});