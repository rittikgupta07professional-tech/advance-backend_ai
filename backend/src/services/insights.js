import { schoolDay, lastSchoolDays, TERM_DAYS } from '../dates.js';
import { Assignment, Register, Submission } from '../models/index.js';


const avg = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);

export const letter = (score) => score == null? "-" : score >= 90 ? "A" : score > 80 ? "B" :  score > 70 ? "C" : score > 60 ? "D" : "F";




// Everything we know about some students this term,
// built with three queries no matter how many students.

export async function summaries(students) {
  const ids = students.map((s) => s._id);

  const classIds = [
    ...new Set(
      students.map((s) => String(s.class?._id ?? s.class))
    ),
  ];

  const [first] = lastSchoolDays(TERM_DAYS);

  const [registers, assignments, submissions] = await Promise.all([
    Register.find({
      class: { $in: classIds },
      day: { $gte: first },
    })
      .sort('day')
      .lean(),

    Assignment.find({
      class: { $in: classIds },
      due: { $gte: first },
    })
      .sort('due')
      .lean(),

    Submission.find({
      student: { $in: ids },
    }).lean(),
  ]);

  const workOf = Map.groupBy(
    submissions,
    (s) => String(s.student)
  );

  return new Map(
    students.map((student) => {
      const me = String(student._id);

      const classId = String(
        student.class?._id ?? student.class
      );

      const days = registers
        .filter((r) => String(r.class) === classId)
        .flatMap((r) =>
          r.marks
            .filter((m) => String(m.student) === me)
            .map((m) => ({
              day: r.day,
              status: m.status,
            }))
        );

      const mine = new Map(
        (workOf.get(me) ?? []).map((s) => [
          String(s.assignment),
          s,
        ])
      );

      const work = assignments
        .filter((a) => String(a.class) === classId)
        .map((a) => ({
          ...a,
          mine: mine.get(String(a._id)),
        }));

      const marked = work.filter(
        (w) => w.mine?.score !== null &&
          w.mine?.score !== undefined
      );

      const subjects = [...Map.groupBy(
        marked,
        (w) => w.subject
      )]
        .map(([subject, list]) => {
          const marks = list.map(
            (w) =>
              Math.round(
                (w.mine.score / w.outOf) * 100
              )
          );

          return {
            subject,
            average: avg(marks),
            letter: letter(avg(marks)),
            marks,
            change: marks.at(-1) - marks[0],
          };
        })
        .sort((a, b) =>
          a.subject.localeCompare(b.subject)
        );

      const attendance = {
        days,

        present: days.filter(
          (d) => d.status === 'present'
        ).length,

        late: days.filter(
          (d) => d.status === 'late'
        ).length,

        absent: days.filter(
          (d) => d.status === 'absent'
        ).length,

        total: days.length,
      };

      const missing = work.filter(
        (w) =>
          w.due < schoolDay() &&
          !w.mine?.handedInAt &&
          w.mine?.score == null
      );

      const summary = {
        attendance,
        subjects,
        average: avg(
          subjects.map((s) => s.average)
        ),
        missing: missing.length,
      };

      return [
        me,
        {
          ...summary,
          concerns: concerns(summary),
        },
      ];
    })
  );
}

// Plain rules a teacher can check, not a black box.
// The AI only writes words; it never decides who is flagged.

export function concerns({ attendance, subjects, missing }) {
  const list = [];

  const recent = attendance.days.slice(-10);
  const away = recent.filter(
    (d) => d.status === 'absent'
  ).length;

  if (away >= 3) {
    list.push({
      kind: 'attendance',
      weight: away * 6,
      text: `Absent ${away} of the last ${recent.length} days`,
    });
  }

  const [drop] = subjects
    .filter(
      (s) => s.marks.length >= 3 && s.change <= -12
    )
    .sort((a, b) => a.change - b.change);

  if (drop) {
    list.push({
      kind: 'marks',
      weight: -drop.change,
      subject: drop.subject,
      text: `${drop.subject} is down ${-drop.change} points this term`,
    });
  }

  if (missing >= 3) {
    list.push({
      kind: 'missing',
      weight: missing * 4,
      text: `${missing} assignments not handed in`,
    });
  }

  return list.sort((a, b) => b.weight - a.weight);
}
