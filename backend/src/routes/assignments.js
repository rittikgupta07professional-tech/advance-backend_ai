
import { Router } from 'express';
import { z } from 'zod';
import { schoolDay } from '../dates.js';
import { check, date, found, HttpError, id } from '../http.js';
import { allow } from '../middleware/auth.js';
import { Assignment, Lesson, Submission, User } from '../models/index.js';

export const router = Router();

const out = (a) => ({
  id: a._id,
  title: a.title,
  details: a.details,
  subject: a.subject,
  due: a.due,
  outOf: a.outOf,
  class: a.class,
  teacher: a.teacher,
  overdue: a.due < schoolDay(),
});

// Only the teacher who set it (or an admin) can open its marks.
const owned = async (req) => {
  const assignment = await found(
    Assignment.findById(req.params.id).populate('class', 'name'),
    'Assignment'
  );

  if (req.user.role !== 'admin' && !req.user._id.equals(assignment.teacher))
    throw new HttpError(403, 'This is not your assignment');

  return assignment;
};

router.get('/', async (req, res) => {
  const { user } = req;

  const filter = {
    admin: {},
    teacher: { teacher: user._id },
    student: { class: user.class?._id }
  }[user.role];

  const list = await Assignment.find(filter)
    .populate('class', 'name')
    .populate('teacher', 'name')
    .sort('-due')
    .lean();

  const ids = list.map((a) => a._id);

  if (user.role === 'student') {
    const mine = await Submission.find({
      student: user._id,
      assignment: { $in: ids }
    }).lean();

    return res.json(
      list.map((a) => {
        const s = mine.find((m) => m.assignment.equals(a._id));

        return {
          ...out(a),
          mine: s
            ? {
                answer: s.answer,
                handedInAt: s.handedInAt,
                score: s.score,
                feedback: s.feedback
              }
            : null,
        };
      })
    );
  }

  const [counts, sizes] = await Promise.all([
    Submission.aggregate([
      { $match: { assignment: { $in: ids } } },
      {
        $group: {
          _id: '$assignment',
          handedIn: {
            $sum: {
              $cond: [{ $ifNull: ['$handedInAt', false] }, 1, 0]
            }
          },
          marked: {
            $sum: {
              $cond: [{ $ne: [{ $type: '$score' }, 'missing'] }, 1, 0]
            }
          },
        },
      },
    ]),
    User.aggregate([
      { $match: { role: 'student' } },
      { $group: { _id: '$class', count: { $sum: 1 } } }
    ]),
  ]);

  res.json(
    list.map((a) => {
      const c = counts.find((x) => x._id.equals(a._id));

      return {
        ...out(a),
        handedIn: c?.handedIn ?? 0,
        marked: c?.marked ?? 0,
        students: sizes.find((s) => s._id?.equals(a.class._id))?.count ?? 0,
      };
    })
  );
});

router.post('/', allow('teacher'), async (req, res) => {
  const data = check(
    z.object({
      class: id,
      title: z.string().trim().min(2).max(120),
      details: z.string().trim().max(2000).optional(),
      due: date,
      outOf: z.int().min(1).max(100).default(100),
    }),
    req.body,
  );

  if (!(await Lesson.exists({
    teacher: req.user._id,
    class: data.class
  })))
    throw new HttpError(403, "You don't teach this class");

  const assignment = await Assignment.create({
    ...data,
    teacher: req.user._id,
    subject: req.user.subject
  });

  res.status(201).json({ id: assignment._id });
});

router.delete('/:id', allow('admin', 'teacher'), async (req, res) => {
  const assignment = await owned(req);

  await Submission.deleteMany({ assignment: assignment._id });
  await assignment.deleteOne();

  res.status(204).end();
});

router.get('/:id/marks', allow('admin', 'teacher'), async (req, res) => {
  const assignment = await owned(req);

  const [students, work] = await Promise.all([
    User.find({
      role: 'student',
      class: assignment.class._id
    }).sort('name').lean(),

    Submission.find({ assignment: assignment._id }).lean(),
  ]);

  res.json({
    ...out(assignment),

    students: students.map((s) => {
      const w = work.find((x) => x.student.equals(s._id));

      return {
        id: s._id,
        name: s.name,
        portrait: s.portrait,
        answer: w?.answer,
        handedInAt: w?.handedInAt ?? null,
        score: w?.score ?? null,
        feedback: w?.feedback ?? '',
      };
    }),
  });
});

router.put('/:id/marks', allow('admin', 'teacher'), async (req, res) => {
  const assignment = await owned(req);

  const { marks } = check(
    z.object({
      marks: z
        .array(
          z.object({
            student: id,
            score: z
              .number()
              .min(0)
              .max(assignment.outOf, `The most you can give is ${assignment.outOf}`)
              .nullable(),
            feedback: z.string().trim().max(500).optional(),
          }),
        )
        .max(40),
    }),
    req.body,
  );

  const inClass = new Set(
    (await User.distinct('_id', {
      role: 'student',
      class: assignment.class._id
    })).map(String),
  );

  if (marks.some((m) => !inClass.has(m.student)))
    throw new HttpError(400, 'One of these students is not in this class');

  if (marks.length) {
    await Submission.bulkWrite(
      marks.map(({ student, score, feedback }) => ({
        updateOne: {
          filter: { assignment: assignment._id, student },
          update: score === null
            ? { $unset: { score: 1 }, $set: { feedback } }
            : { $set: { score, feedback } },
          upsert: true,
        },
      })),
    );
  }

  res.status(204).end();
});

router.post('/:id/hand-in', allow('student'), async (req, res) => {
  const { answer } = check(
    z.object({
      answer: z.string().trim().min(1, 'Write your answer first').max(5000)
    }),
    req.body,
  );

  const assignment = await found(
    Assignment.findOne({
      _id: req.params.id,
      class: req.user.class?._id
    }),
    'Assignment'
  );

  const key = {
    assignment: assignment._id,
    student: req.user._id
  };

  if (await Submission.exists({ ...key, score: { $exists: true } }))
    throw new HttpError(409, 'This has already been marked');

  await Submission.updateOne(
    key,
    { $set: { answer, handedInAt: new Date() } },
    { upsert: true }
  );

  res.status(204).end();
});
