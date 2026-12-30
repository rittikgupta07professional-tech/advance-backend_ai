import { Router } from "express";
import { z } from "zod";
import { check, found, HttpError } from "../http.js";
import { allow, mustTeach } from "../middleware/auth.js";
import { Class, Lesson, SUBJECTS, User } from "../models/index.js";

export const router = Router();

const id = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid MongoDB ID");

// Get all classes
router.get("/", allow("admin", "teacher"), async (req, res) => {
  const filter =
    req.user.role === "admin"
      ? {}
      : {
          $or: [
            {
              _id: {
                $in: await Lesson.distinct("class", {
                  teacher: req.user._id,
                }),
              },
            },
            {
              homeroom: req.user._id,
            },
          ],
        };

  const [classes, sizes] = await Promise.all([
    Class.find(filter)
      .populate("homeroom", "name portrait")
      .sort("name")
      .lean(),

    User.aggregate([
      { $match: { role: "student" } },
      {
        $group: {
          _id: "$class",
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  res.json(
    classes.map((c) => ({
      id: c._id,
      name: c.name,
      room: c.room,
      homeroom: c.homeroom,
      students: sizes.find((s) => s._id?.equals(c._id))?.count ?? 0,
    })),
  );
});

// Class validation schema
const input = z.object({
  name: z.string().trim().min(1).max(20),
  room: z.string().trim().max(30).optional(),
  homeroom: id,
});

// Create class
router.post("/", allow("admin"), async (req, res) => {
  const data = check(input, req.body);

  res.status(201).json({
    id: (await Class.create(data))._id,
  });
});

// Delete class
router.delete("/:id", allow("admin"), async (req, res) => {
  const group = await found(Class.findById(req.params.id), "Class");

  if (await User.exists({ class: group._id })) {
    throw new HttpError(409, "Move its students to another class first");
  }

  await Lesson.deleteMany({ class: group._id });
  await group.deleteOne();

  res.status(204).end();
});

// Update student seat
router.put("/:id/seats", allow("admin", "teacher"), async (req, res) => {
  await mustTeach(req.user, req.params.id);

  const { student, seat } = check(
    z.object({
      student: id,
      seat: z.int().min(0).max(23),
    }),
    req.body,
  );

  const mover = await found(
    User.findOne({
      _id: student,
      class: req.params.id,
      role: "student",
    }),
    "Student",
  );

  await User.bulkWrite([
    {
      updateOne: {
        filter: {
          class: mover.class,
          role: "student",
          seat,
          _id: { $ne: mover._id },
        },
        update: {
          $set: { seat: mover.seat },
        },
      },
    },
    {
      updateOne: {
        filter: { _id: mover._id },
        update: {
          $set: { seat },
        },
      },
    },
  ]);

  res.status(204).end();
});

/* -------- Lessons Table -------- */

// Lesson response formatter
const lessonOut = (l) => ({
  id: l._id,
  class: l.class,
  teacher: l.teacher,
  subject: l.subject,
  room: l.room,
  day: l.day,
  period: l.period,
});

// Get lessons
router.get("/lesson", async (req, res) => {
  const filters = {
    admin: {},
    teacher: { teacher: req.user._id },
    student: { class: req.user.class?._id },
  };

  const lesson = await Lesson.find(filters[req.user.role])
    .populate("class", "name")
    .populate("teacher", "name portrait")
    .sort("day period")
    .lean();

  res.json(lesson.map(lessonOut));
});

// Create lesson
router.post("/lesson", allow("admin"), async (req, res) => {
  const data = check(
    z.object({
      class: id,
      teacher: id,
      subject: z.enum(SUBJECTS),
      room: z.string().trim().min(1).max(30),
      day: z.int().min(1).max(5),
      period: z.int().min(1).max(6),
    }),
    req.body,
  );

  await found(Class.exists({ _id: data.class }), "Class");
  await found(
    User.exists({ _id: data.teacher, role: "teacher" }),
    "Teacher",
  );

  const lesson = await Lesson.create(data);

  res.status(201).json({
    id: lesson._id,
  });
});

// Delete lesson
router.delete("/lesson/:id", allow("admin"), async (req, res) => {
  await (await found(Lesson.findById(req.params.id), "Lesson")).deleteOne();

  res.status(204).end();
});