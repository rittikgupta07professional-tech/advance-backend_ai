
import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";

import { check, found, HttpError } from "../http.js";
import { allow } from "../middleware/auth.js";
import { Class, Lesson, SUBJECTS, User } from "../models/index.js";

const router = Router();

// Every route in this file is accessible only to admins.
router.use(allow("admin"));

// MongoDB ObjectId validation
const id = z.string().regex(
  /^[0-9a-fA-F]{24}$/,
  "Invalid MongoDB ID"
);

// Teacher input validation
const input = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  subject: z.enum(SUBJECTS),
});

// GET /teachers
// Fetch all teachers with their lesson count and assigned classes.
router.get("/", async (req, res) => {
  const [teachers, lessons, homerooms] = await Promise.all([
    User.find({ role: "teacher" }).sort("name").lean(),

    Lesson.find()
      .populate("class", "name")
      .lean(),

    Class.find({ homeroom: { $ne: null } }).lean(),
  ]);

  const result = teachers.map((teacher) => {
    const mine = lessons.filter(
      (lesson) =>
        String(lesson.teacher) === String(teacher._id)
    );

    const classes = [
      ...new Set(
        mine
          .map((lesson) => lesson.class?.name)
          .filter(Boolean)
      ),
    ].sort();

    const homeroom = homerooms.find(
      (classDoc) =>
        String(classDoc.homeroom) === String(teacher._id)
    );

    return {
      id: teacher._id,
      name: teacher.name,
      email: teacher.email,
      subject: teacher.subject,
      portrait: teacher.portrait,
      lessons: mine.length,
      classes,
      homeroom: homeroom?.name,
    };
  });

  res.json(result);
});

// POST /teachers
// Create a new teacher.
router.post("/", async (req, res) => {
  const data = check(input, req.body);

  // Check whether the email is already registered.
  const existingTeacher = await User.exists({
    email: data.email,
  });

  if (existingTeacher) {
    throw new HttpError(409, "Email is already registered");
  }

  // Generate a temporary password.
  const password = `fernhill-${randomBytes(4).toString("hex")}`;

  const teacher = await User.create({
    ...data,
    password,
    role: "teacher",
  });

  res.status(201).json({
    id: teacher._id,
    password,
  });
});

// PUT /teachers/:id
// Update an existing teacher.
router.put("/:id", async (req, res) => {
  const teacherId = check(id, req.params.id);
  const data = check(input, req.body);

  const teacher = await found(
    User.findOne({
      _id: teacherId,
      role: "teacher",
    }),
    "Teacher"
  );

  // Prevent assigning an email already used by another account.
  const existingTeacher = await User.exists({
    email: data.email,
    _id: { $ne: teacher._id },
  });

  if (existingTeacher) {
    throw new HttpError(409, "Email is already registered");
  }

  teacher.set(data);

  await teacher.save();

  res.json({
    id: teacher._id,
  });
});

// DELETE /teachers/:id
// Delete a teacher if they have no assigned lessons.
router.delete("/:id", async (req, res) => {
  const teacherId = check(id, req.params.id);

  const teacher = await found(
    User.findOne({
      _id: teacherId,
      role: "teacher",
    }),
    "Teacher"
  );

  // A teacher cannot be deleted while lessons are assigned.
  if (
    await Lesson.exists({
      teacher: teacher._id,
    })
  ) {
    throw new HttpError(
      409,
      "Give their lessons to someone else first"
    );
  }

  // Remove the teacher as homeroom teacher from all classes.
  await Class.updateMany(
    {
      homeroom: teacher._id,
    },
    {
      $unset: {
        homeroom: 1,
      },
    }
  );

  await teacher.deleteOne();

  res.status(204).end();
});

export default router;
